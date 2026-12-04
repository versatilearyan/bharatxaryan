"use client";

/** Spy in the Village: the home screen, or the room you are in. Comes back to your room if you were in one. */
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import { spyApi, type SpyRoom } from "@/lib/api/spy";
import { rememberPlayed } from "@/lib/games/live";
import { SpyHome } from "./SpyHome";
import { SpyRoomView } from "./SpyRoomView";

export function SpyScreen({ roomId }: { roomId?: string }) {
  const [room, setRoom] = useState<SpyRoom | null>(null);
  const [checking, setChecking] = useState(true);

  useEffect(() => {
    rememberPlayed("spy");
    let stop = false;
    void (async () => {
      try {
        const want = roomId ?? (await spyApi.home()).myRoom;
        if (want && !stop) {
          const r = await spyApi.view(want).catch(() => (roomId ? spyApi.join({ id: roomId }) : null));
          if (r && !stop) setRoom(r);
        }
      } catch {
        // stay on the home screen
      } finally {
        if (!stop) setChecking(false);
      }
    })();
    return () => {
      stop = true;
    };
  }, [roomId]);

  if (checking) {
    return (
      <div className="grid h-full place-items-center bg-[#0d2a6b] text-white">
        <Loader2 className="h-8 w-8 animate-spin" />
      </div>
    );
  }
  if (room) return <SpyRoomView key={room.id} initial={room} onLeft={() => setRoom(null)} />;
  return <SpyHome onEnter={setRoom} />;
}
