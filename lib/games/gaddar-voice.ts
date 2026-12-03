"use client";

/**
 * Voice for a Gaddaar table (a game of its own, not inside a voice room). Everyone in the game joins a LiveKit channel
 * and listens; in the baithak the server lets only the player whose 30-second turn it is speak, and this turns that
 * player's mic on for their turn and off again after. Echo cancellation and noise suppression are on.
 */
import { useEffect, useRef, useState } from "react";
import { Room, RoomEvent, Track, AudioPresets, type RemoteTrack } from "livekit-client";
import { gaddarApi } from "@/lib/api/gaddar";
import { duckRoomVoice } from "@/lib/app/voice-duck";

export type TableVoice = { state: "off" | "connecting" | "on" | "error"; /** user ids talking right now */ talking: string[]; micOn: boolean };

const idOf = (identity: string) => (identity.startsWith("user-") ? identity.slice(5) : identity);

/** key: the table key ("t:…"); on: while a game is running; speak: it's my turn in the baithak. */
export function useTableVoice(key: string | null, on: boolean, speak: boolean): TableVoice {
  const [state, setState] = useState<TableVoice["state"]>("off");
  const [talking, setTalking] = useState<string[]>([]);
  const [micOn, setMicOn] = useState(false);
  const roomRef = useRef<Room | null>(null);
  const speakRef = useRef(speak);
  speakRef.current = speak;

  // Join while the game runs, leave when it stops
  useEffect(() => {
    if (!key || !on) return;
    let cancelled = false;
    const room = new Room({
      adaptiveStream: false,
      dynacast: false,
      disconnectOnPageLeave: true,
      audioCaptureDefaults: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      publishDefaults: { audioPreset: AudioPresets.speech, dtx: true, red: true },
    });
    roomRef.current = room;
    const box = document.createElement("div");
    box.style.display = "none";
    document.body.appendChild(box);
    const sync = () => {
      if (cancelled) return;
      const ids = room.activeSpeakers.map((p) => idOf(p.identity));
      setTalking((was) => (was.length === ids.length && was.every((x, i) => x === ids[i]) ? was : ids));
      setMicOn(room.localParticipant.isMicrophoneEnabled);
    };
    // The server gives the right to speak a moment after the turn starts: (re)try the mic when it arrives
    const applyMic = () => {
      if (cancelled || room.state !== "connected") return;
      const want = speakRef.current && room.localParticipant.permissions?.canPublish !== false;
      if (want !== room.localParticipant.isMicrophoneEnabled) {
        void room.localParticipant
          .setMicrophoneEnabled(want)
          .then(sync)
          .catch(() => undefined);
      }
    };
    room
      .on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
        if (track.kind !== Track.Kind.Audio) return;
        track.detach().forEach((old) => old.remove());
        box.appendChild(track.attach());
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
      .on(RoomEvent.Disconnected, () => !cancelled && setState("off"));
    setState("connecting");
    // One voice at a time: a voice room you're in goes quiet while the game's voice is on
    const unduck = duckRoomVoice();
    void (async () => {
      try {
        const v = await gaddarApi.voice(key);
        if (cancelled || !v?.token || !v.url) return;
        await room.connect(v.url, v.token, { autoSubscribe: true });
        if (cancelled) return;
        setState("on");
        await room.startAudio().catch(() => undefined);
        applyMic();
        sync();
      } catch {
        if (!cancelled) setState("error");
      }
    })();
    (room as Room & { __apply?: () => void }).__apply = applyMic;
    return () => {
      cancelled = true;
      unduck();
      void room.disconnect(true);
      box.remove();
      roomRef.current = null;
      setTalking([]);
      setMicOn(false);
      setState("off");
    };
  }, [key, on]);

  // My turn starts or ends
  useEffect(() => {
    const room = roomRef.current as (Room & { __apply?: () => void }) | null;
    room?.__apply?.();
    // A tap started the turn on some phones: make sure sound can play
    if (room && speak) void room.startAudio().catch(() => undefined);
  }, [speak]);

  return { state, talking, micOn };
}
