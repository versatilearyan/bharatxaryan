"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { musicApi, roomMusicSend, roomMusicTopic, type RoomNowPlaying } from "@/lib/api/music";
import { publish, subscribe } from "@/lib/realtime/stomp";
import { LIBRARY, MAX_SONG_MB, isExternalSong, type Song } from "./music";
import { useApp } from "./store";

const STORAGE_KEY = "panchayat-music-v2";
type Saved = { favourites: string[]; volume: number };
/** Saved on its own and written the moment it changes, so a reload keeps it. */
const MUSIC_OFF_KEY = "panchayat-music-off-v1";

/** Reads an audio file's length in seconds. */
function durationOf(file: Blob) {
  return new Promise<number>((resolve) => {
    const a = new Audio();
    const url = URL.createObjectURL(file);
    a.preload = "metadata";
    a.onloadedmetadata = () => {
      resolve(Number.isFinite(a.duration) ? Math.round(a.duration) : 0);
      URL.revokeObjectURL(url);
    };
    a.onerror = () => {
      resolve(0);
      URL.revokeObjectURL(url);
    };
    a.src = url;
  });
}

/** A song from another site, or a file on another address, needs a CORS request so it can go into the call. */
function needsCors(song?: Song) {
  if (!song?.src) return false;
  if (isExternalSong(song)) return true;
  try {
    return new URL(song.src, window.location.href).origin !== window.location.origin;
  } catch {
    return false;
  }
}

/** Identifies a song in the room's now-playing messages (they carry no sender or id). */
const songKey = (title: string, artist: string) => JSON.stringify([title, artist]);

function useMusicState() {
  const { activeRoomId, toast, signedIn } = useApp();
  const [favourites, setFavourites] = useState<string[]>([]);
  const [volume, setVolumeState] = useState(0.8);
  /** This listener turned room music off: the music pill is hidden and nothing plays for them. */
  const [musicOff, setMusicOffState] = useState(false);
  const setMusicOff = useCallback((off: boolean) => {
    setMusicOffState(off);
    try {
      window.localStorage.setItem(MUSIC_OFF_KEY, off ? "1" : "0");
    } catch {
      /* storage unavailable */
    }
  }, []);
  const hydrated = useRef(false);

  useEffect(() => {
    try {
      const s = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Saved>;
      if (Array.isArray(s.favourites)) setFavourites(s.favourites);
      if (typeof s.volume === "number") setVolumeState(s.volume);
      setMusicOffState(window.localStorage.getItem(MUSIC_OFF_KEY) === "1");
    } catch {
      /* nothing saved */
    }
    hydrated.current = true;
  }, []);
  useEffect(() => {
    if (!hydrated.current) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ favourites, volume } satisfies Saved));
    } catch {
      /* storage unavailable */
    }
  }, [favourites, volume]);

  /* ---- The shared library: songs people uploaded (live for everyone at once) ---- */
  const [uploaded, setUploaded] = useState<Song[]>([]);
  const [loaded, setLoaded] = useState(false);
  /** Songs from Audius / Jamendo that were ordered here, so the queue can find them again. */
  const [external, setExternal] = useState<Record<string, Song>>({});
  const refreshSongs = useCallback(async () => {
    try {
      setUploaded(await musicApi.songs());
    } catch {
      /* the built-in songs still work */
    } finally {
      setLoaded(true);
    }
  }, []);
  useEffect(() => {
    if (signedIn) void refreshSongs();
  }, [signedIn, refreshSongs]);

  const library = useMemo<Song[]>(() => [...uploaded, ...LIBRARY.map((s) => ({ ...s, source: "built-in" as const }))], [uploaded]);
  const songById = useCallback((id: string) => library.find((s) => s.id === id) ?? external[id], [library, external]);
  const mine = useMemo(() => uploaded.filter((s) => s.mine), [uploaded]);

  /** Upload an MP3 or M4A. It is in everyone's library straight away. */
  const upload = useCallback(
    async (file: File, title: string, artist: string) => {
      if (!/\.(mp3|m4a)$/i.test(file.name)) return toast("Pick an MP3 or M4A file", "error"), false;
      if (file.size > MAX_SONG_MB * 1024 * 1024) return toast(`Songs can be up to ${MAX_SONG_MB} MB`, "error"), false;
      try {
        const duration = await durationOf(file);
        const song = await musicApi.upload(file, title.trim(), artist.trim() || "Unknown artist", duration);
        setUploaded((l) => [song, ...l.filter((x) => x.id !== song.id)]);
        toast("Your song is live for everyone 🎵", "gold");
        return true;
      } catch (e) {
        toast(e instanceof Error && e.message ? e.message : "Couldn't upload the song", "error");
        return false;
      }
    },
    [toast],
  );
  const removeSong = useCallback(
    async (id: string) => {
      try {
        await musicApi.remove(id);
        setUploaded((l) => l.filter((s) => s.id !== id));
      } catch (e) {
        toast(e instanceof Error && e.message ? e.message : "Couldn't remove the song", "error");
      }
    },
    [toast],
  );
  const toggleFavourite = useCallback((id: string) => setFavourites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f])), []);

  /* ---- The room's player ---- */
  const audio = useRef<HTMLAudioElement | null>(null);
  const [queue, setQueue] = useState<string[]>([]);
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [pos, setPos] = useState(0);
  /** Bumped when a finished song hands over to the next one, so the same song ordered twice still restarts. */
  const [turn, setTurn] = useState(0);
  const loadedTurn = useRef(0);
  const current = queue[index] ? songById(queue[index]) : undefined;
  /** The song that could not be sent into the call (the host of the file refused the request), so it plays only here. */
  const [onlyHere, setOnlyHere] = useState<string | null>(null);

  /* ---- One song at a time in a room (owner, 2026-12-07): someone else's song on air blocks starting yours, and a
   * song someone else starts stops yours. The music topic carries no sender, so the songs I announced lately tell
   * mine from theirs. ---- */
  /** The song (id) my audio actually started; only then is it announced to the room. */
  const [startedId, setStartedId] = useState<string | null>(null);
  const currentIdRef = useRef<string | undefined>(undefined);
  currentIdRef.current = current?.id;
  const nowPlayingRef = useRef<RoomNowPlaying | null>(null);
  const sentByMe = useRef<string[]>([]);
  /** When the room last said a song is playing. An old "playing" (left by someone whose phone closed) never blocks. */
  const nowPlayingAt = useRef(0);
  const othersOnAir = useCallback(() => {
    const np = nowPlayingRef.current;
    const fresh = Date.now() - nowPlayingAt.current < 8 * 60 * 1000;
    return !!np && np.playing && fresh && !sentByMe.current.includes(songKey(np.title, np.artist));
  }, []);
  const onAirWarning = useCallback(() => {
    const np = nowPlayingRef.current;
    toast(`🎵 "${np?.title ?? "A song"}" abhi chal raha hai. Uske khatam hone ke baad apna gaana chalao.`, "error");
  }, [toast]);

  useEffect(() => {
    const a = new Audio();
    audio.current = a;
    a.ontimeupdate = () => setPos(a.currentTime);
    a.onpause = () => setPlaying(false);
    a.onplay = () => {
      setPlaying(true);
      setStartedId(currentIdRef.current ?? null);
    };
    return () => {
      a.pause();
      audio.current = null;
    };
  }, []);
  useEffect(() => {
    if (audio.current) audio.current.volume = volume;
  }, [volume]);
  // Music off: silent for this listener (the room's queue carries on for everyone else)
  useEffect(() => {
    if (audio.current) audio.current.muted = musicOff;
  }, [musicOff]);

  // Load the current song when it changes
  const src = current?.src;
  const cors = needsCors(current);
  const currentId = current?.id;
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    if (!src) {
      a.pause();
      a.removeAttribute("src");
      setPos(0);
      return;
    }
    const fresh = loadedTurn.current !== turn;
    loadedTurn.current = turn;
    if (a.src.endsWith(src) && a.src !== "" && !fresh) return;
    a.crossOrigin = cors ? "anonymous" : null;
    a.onerror = () => {
      // The other site did not allow the request: play it for this person only, instead of nothing
      if (a.crossOrigin) {
        a.crossOrigin = null;
        a.src = src;
        setOnlyHere(currentId ?? null);
        toast("This song plays only for you", "error");
        a.play().catch(() => setPlaying(false));
      } else {
        toast("This song couldn't be played", "error");
      }
    };
    setOnlyHere(null);
    setStartedId(null);
    a.src = src;
    setPos(0);
    // Someone else's song is on air: yours waits (loaded, not playing) until theirs ends
    if (othersOnAir()) {
      setPlaying(false);
      onAirWarning();
      return;
    }
    a.play().catch(() => setPlaying(false));
  }, [src, cors, currentId, toast, othersOnAir, onAirWarning, turn]);

  /** The song now playing is done (it ended, or was skipped): it leaves the ordered list and the next ordered
   * song plays. The list never loops back to a song that already played; when it's empty the music stops. */
  const indexRef = useRef(index);
  indexRef.current = index;
  const next = useCallback(() => {
    const at = indexRef.current;
    setQueue((q) => {
      const rest = q.filter((_, i) => i !== at);
      setIndex(at < rest.length ? at : 0);
      return rest;
    });
    setTurn((t) => t + 1);
  }, []);
  // At the end of a song: repeat it, or the next ordered song plays
  useEffect(() => {
    const a = audio.current;
    if (!a) return;
    a.onended = () => {
      if (repeat) {
        a.currentTime = 0;
        a.play().catch(() => {});
      } else next();
    };
  }, [repeat, next]);

  /** Order a song from the library, or one found in Audius / Jamendo. */
  const order = useCallback(
    (idOrSong: string | Song) => {
      const s = typeof idOrSong === "string" ? songById(idOrSong) : idOrSong;
      if (!s) return;
      if (typeof idOrSong !== "string") setExternal((e) => ({ ...e, [s.id]: s }));
      setQueue((q) => {
        if (!q.length) setIndex(0);
        return [...q, s.id];
      });
      toast(`🎵 ${s.title} added to the room's songs`);
    },
    [songById, toast],
  );
  const removeFromQueue = useCallback(
    (at: number) => {
      setQueue((q) => q.filter((_, i) => i !== at));
      setIndex((i) => (at < i ? i - 1 : at === i && i >= queue.length - 1 ? 0 : i));
    },
    [queue.length],
  );
  const playAt = useCallback(
    (at: number) => {
      setIndex(at);
      if (othersOnAir()) return onAirWarning();
      audio.current?.play().catch(() => {});
    },
    [othersOnAir, onAirWarning],
  );
  const toggle = useCallback(() => {
    const a = audio.current;
    if (!a || !src) return;
    if (a.paused) {
      if (othersOnAir()) return onAirWarning();
      a.play().catch(() => {});
    } else a.pause();
  }, [src, othersOnAir, onAirWarning]);
  const seek = useCallback((t: number) => {
    if (audio.current) audio.current.currentTime = t;
  }, []);
  const setVolume = useCallback((v: number) => setVolumeState(Math.max(0, Math.min(1, v))), []);

  const audioElement = useCallback(() => audio.current, []);

  // Leaving the room stops its music
  useEffect(() => {
    if (activeRoomId) return;
    setQueue([]);
    setIndex(0);
    audio.current?.pause();
  }, [activeRoomId]);

  /* ---- Letting everyone else in the room see what's playing (the audio itself already reaches them
   * through the room's call) ---- */
  // Server rooms (chess etc.) use a string app id like "srv-1503", not a real backend voice-room id —
  // the backend's now-playing endpoints only know the latter, so this whole sync is skipped for them.
  const syncRoomId = activeRoomId && /^\d+$/.test(activeRoomId) ? activeRoomId : null;
  const [roomNowPlaying, setRoomNowPlayingState] = useState<RoomNowPlaying | null>(null);
  const setRoomNowPlaying = useCallback((np: RoomNowPlaying | null) => {
    if (np?.playing) nowPlayingAt.current = Date.now();
    nowPlayingRef.current = np;
    setRoomNowPlayingState(np);
  }, []);
  useEffect(() => {
    setRoomNowPlaying(null);
    if (!syncRoomId) return;
    let live = true;
    musicApi.nowPlaying(syncRoomId).then((np) => live && setRoomNowPlaying(np)).catch(() => undefined);
    return subscribe(roomMusicTopic(syncRoomId), (body) => {
      if (!live) return;
      setRoomNowPlaying(body as RoomNowPlaying | null);
      // Someone else started a song while mine was on (both pressed play together, or an app without this
      // check): mine stops, theirs stays the room's song (nothing is announced for mine stopping)
      const a = audio.current;
      if (a && !a.paused && othersOnAir()) {
        hadCurrent.current = false;
        setStartedId(null);
        a.pause();
        toast(`🎵 "${(body as RoomNowPlaying).title}" chal raha hai, isliye aapka gaana rok diya.`, "error");
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncRoomId]);
  // Only ever broadcast when I actually have something queued, or when I just did (so I can clear it
  // for everyone when my own queue ends) — never on mount just because I haven't queued anything, or
  // whatever someone else is playing in this room would wrongly look cleared for everyone.
  const hadCurrent = useRef(false);
  useEffect(() => {
    if (!syncRoomId) return;
    // Announced only once my audio really started (a song waiting behind someone else's isn't announced)
    if (current && startedId === current.id) {
      hadCurrent.current = true;
      const k = songKey(current.title, current.artist);
      sentByMe.current = [k, ...sentByMe.current.filter((x) => x !== k)].slice(0, 5);
      publish(roomMusicSend(syncRoomId), { title: current.title, artist: current.artist, playing });
    } else if (!current && hadCurrent.current) {
      hadCurrent.current = false;
      publish(roomMusicSend(syncRoomId), null);
    }
  }, [syncRoomId, current?.id, current?.title, current?.artist, playing, startedId]);

  return {
    library, songById, mine, loaded, refreshSongs, upload, removeSong, favourites, toggleFavourite,
    queue, index, current, playing, repeat, setRepeat, pos, volume, setVolume, order, removeFromQueue, playAt, toggle, next, seek,
    musicOff, setMusicOff, onlyHere,
    /** What's playing in the room right now, for display only (MusicPill): mine if I have something
     *  queued, else whatever the last broadcast said (maybe nobody, maybe someone else). */
    roomNowPlaying,
    /** The element the current song plays in (streamed into a live room's call by whoever plays it). */
    audioElement,
  };
}

export type MusicState = ReturnType<typeof useMusicState>;
const Ctx = createContext<MusicState | null>(null);

export function MusicProvider({ children }: { children: ReactNode }) {
  const state = useMusicState();
  return <Ctx.Provider value={state}>{children}</Ctx.Provider>;
}

export function useMusic() {
  const v = useContext(Ctx);
  if (!v) throw new Error("useMusic must be used inside <MusicProvider>");
  return v;
}
