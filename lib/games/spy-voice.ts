"use client";

/**
 * Voice for a Spy in the Village room: one LiveKit channel per room. Everyone listens; the server decides who may talk
 * (players in the lobby and on the result screen, only the speaker while describing). wantMic: this phone wants its mic
 * on (my turn, or I tapped the mic in the lobby). speakerOn: false mutes what I hear.
 */
import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, AudioPresets, type RemoteTrack } from "livekit-client";
import { spyApi } from "@/lib/api/spy";
import { duckRoomVoice } from "@/lib/app/voice-duck";

export type SpyVoice = {
  state: "off" | "connecting" | "on" | "error";
  talking: string[];
  micOn: boolean;
  /** The browser blocked sound until a tap: call unlock() from a tap. */
  blocked: boolean;
  /** Set when the mic could not be opened (no permission, no device). */
  micError: string | null;
  unlock: () => void;
};

const idOf = (identity: string) => (identity.startsWith("user-") ? identity.slice(5) : identity);

export function useSpyVoice(roomId: string | null, wantMic: boolean, speakerOn: boolean): SpyVoice {
  const [state, setState] = useState<SpyVoice["state"]>("off");
  const [talking, setTalking] = useState<string[]>([]);
  const [micOn, setMicOn] = useState(false);
  const [blocked, setBlocked] = useState(false);
  const [micError, setMicError] = useState<string | null>(null);
  const roomRef = useRef<(Room & { __apply?: () => void }) | null>(null);
  const boxRef = useRef<HTMLDivElement | null>(null);
  const wantRef = useRef(wantMic);
  wantRef.current = wantMic;
  const speakerRef = useRef(speakerOn);
  speakerRef.current = speakerOn;

  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      publishDefaults: { audioPreset: AudioPresets.speech, dtx: true, red: true },
    }) as Room & { __apply?: () => void };
    roomRef.current = room;
    const box = document.createElement("div");
    box.style.display = "none";
    document.body.appendChild(box);
    boxRef.current = box;
    const sync = () => {
      if (cancelled) return;
      const ids = room.activeSpeakers.map((p) => idOf(p.identity));
      setTalking((was) => (was.length === ids.length && was.every((x, i) => x === ids[i]) ? was : ids));
      setMicOn(room.localParticipant.isMicrophoneEnabled);
    };
    const applyMic = () => {
      if (cancelled || room.state !== "connected") return;
      const want = wantRef.current && room.localParticipant.permissions?.canPublish !== false;
      if (want !== room.localParticipant.isMicrophoneEnabled) {
        void room.localParticipant
          .setMicrophoneEnabled(want)
          .then(() => {
            setMicError(null);
            sync();
          })
          .catch((e: unknown) => {
            if (!want || cancelled) return;
            const name = (e as { name?: string })?.name ?? "";
            setMicError(
              name === "NotAllowedError" || name === "SecurityError"
                ? "Allow the microphone for Panchayat in your phone settings to talk."
                : name === "NotFoundError"
                  ? "No microphone was found on this device."
                  : "Your mic couldn't start. Try again.",
            );
          });
      }
    };
    room.__apply = applyMic;
    room
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach().forEach((old) => old.remove());
        const el = track.attach();
        el.muted = !speakerRef.current;
        box.appendChild(el);
      })
      .on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => track.detach().forEach((el) => el.remove()))
      .on(RoomEvent.ActiveSpeakersChanged, sync)
      .on(RoomEvent.LocalTrackPublished, sync)
      .on(RoomEvent.LocalTrackUnpublished, sync)
      .on(RoomEvent.ParticipantPermissionsChanged, () => {
        applyMic();
        sync();
      })
      .on(RoomEvent.Reconnected, () => {
        setState("on");
        applyMic();
      })
      .on(RoomEvent.AudioPlaybackStatusChanged, () => !cancelled && setBlocked(!room.canPlaybackAudio))
      .on(RoomEvent.Disconnected, () => !cancelled && setState("off"));
    setState("connecting");
    const unduck = duckRoomVoice();
    void (async () => {
      try {
        const v = await spyApi.voice(roomId);
        if (cancelled || !v?.token || !v.url) return;
        await room.connect(v.url, v.token, { autoSubscribe: true });
        if (cancelled) return;
        setState("on");
        await room.startAudio().catch(() => undefined);
        setBlocked(!room.canPlaybackAudio);
        applyMic();
        sync();
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    return () => {
      cancelled = true;
      unduck();
      void room.disconnect(true);
      box.remove();
      roomRef.current = null;
      boxRef.current = null;
      setTalking([]);
      setMicOn(false);
      setBlocked(false);
      setMicError(null);
      setState("off");
    };
  }, [roomId]);

  useEffect(() => {
    const room = roomRef.current;
    room?.__apply?.();
    if (room && wantMic) void room.startAudio().catch(() => undefined);
  }, [wantMic]);

  useEffect(() => {
    boxRef.current?.querySelectorAll("audio").forEach((a) => {
      (a as HTMLAudioElement).muted = !speakerOn;
    });
  }, [speakerOn]);

  const unlock = () => {
    const room = roomRef.current;
    if (!room) return;
    void room
      .startAudio()
      .then(() => setBlocked(!room.canPlaybackAudio))
      .catch(() => undefined);
  };

  return { state, talking, micOn, blocked, micError, unlock };
}
