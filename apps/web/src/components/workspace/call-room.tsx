'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Room,
  RoomEvent,
  Track,
  type LocalTrackPublication,
  type Participant,
  type RemoteTrack,
  type RemoteTrackPublication,
} from 'livekit-client';
import {
  AlertCircle,
  Loader2,
  Mic,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneOff,
  Radio,
  Users,
  Video,
  VideoOff,
} from 'lucide-react';
import type { CallTokenResponse } from '@aether/shared';
import { apiRequest, ApiRequestError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/user-avatar';

interface CallRoomProps {
  title: string;
  target: { channelId?: string; conversationId?: string };
  initialVideo?: boolean;
  accessToken: string;
  onLeave: () => void;
}

interface TileState {
  identity: string;
  name: string;
  isLocal: boolean;
  isMuted: boolean;
  isSpeaking: boolean;
  videoTrack: Track | null;
  screenTrack: Track | null;
}

export function CallRoom({
  title,
  target,
  initialVideo = false,
  accessToken,
  onLeave,
}: CallRoomProps) {
  const [connState, setConnState] = useState<
    'connecting' | 'connected' | 'reconnecting' | 'error'
  >('connecting');
  const [error, setError] = useState<string | null>(null);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(initialVideo);
  const [screenEnabled, setScreenEnabled] = useState(false);
  const [tiles, setTiles] = useState<TileState[]>([]);

  const roomRef = useRef<Room | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const audioContainerRef = useRef<HTMLDivElement | null>(null);

  const syncParticipants = useCallback((room: Room) => {
    const buildTile = (p: Participant, isLocal: boolean): TileState => {
      let videoTrack: Track | null = null;
      let screenTrack: Track | null = null;
      let micMuted = true;

      p.trackPublications.forEach((pub) => {
        if (pub.source === Track.Source.Microphone) {
          micMuted = pub.isMuted;
        } else if (pub.source === Track.Source.Camera && !pub.isMuted && pub.track) {
          videoTrack = pub.track;
        } else if (pub.source === Track.Source.ScreenShare && !pub.isMuted && pub.track) {
          screenTrack = pub.track;
        }
      });

      return {
        identity: p.identity,
        name: p.name || p.identity,
        isLocal,
        isMuted: micMuted,
        isSpeaking: p.isSpeaking,
        videoTrack,
        screenTrack,
      };
    };

    const next: TileState[] = [buildTile(room.localParticipant, true)];
    room.remoteParticipants.forEach((rp) => {
      next.push(buildTile(rp, false));
    });
    setTiles(next);
  }, []);

  useEffect(() => {
    let active = true;
    const room = new Room({
      adaptiveStream: true,
      dynacast: true,
    });
    roomRef.current = room;

    const attachAudio = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio || !audioContainerRef.current) return;
      const el = track.attach();
      el.dataset.trackSid = track.sid ?? '';
      audioContainerRef.current.appendChild(el);
    };

    const detachAudio = (track: RemoteTrack) => {
      if (track.kind !== Track.Kind.Audio) return;
      track.detach().forEach((el) => el.remove());
    };

    room.on(RoomEvent.Connected, () => {
      if (!active) return;
      setConnState('connected');
      syncParticipants(room);
    });
    room.on(RoomEvent.Reconnecting, () => {
      if (active) setConnState('reconnecting');
    });
    room.on(RoomEvent.Reconnected, () => {
      if (active) setConnState('connected');
    });
    room.on(RoomEvent.ParticipantConnected, () => syncParticipants(room));
    room.on(RoomEvent.ParticipantDisconnected, () => syncParticipants(room));
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack, _pub: RemoteTrackPublication) => {
      attachAudio(track);
      syncParticipants(room);
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      detachAudio(track);
      syncParticipants(room);
    });
    room.on(RoomEvent.LocalTrackPublished, (_pub: LocalTrackPublication) => syncParticipants(room));
    room.on(RoomEvent.LocalTrackUnpublished, () => syncParticipants(room));
    room.on(RoomEvent.TrackMuted, () => syncParticipants(room));
    room.on(RoomEvent.TrackUnmuted, () => syncParticipants(room));
    room.on(RoomEvent.ActiveSpeakersChanged, () => syncParticipants(room));

    (async () => {
      try {
        const res = await apiRequest<CallTokenResponse>('/api/v1/calls/token', {
          method: 'POST',
          accessToken,
          body: {
            ...target,
            isVideo: initialVideo,
          },
        });

        if (!active) return;
        setSessionId(res.sessionId);
        sessionIdRef.current = res.sessionId;

        await room.connect(res.livekitUrl, res.token);
        if (!active) {
          await room.disconnect();
          return;
        }

        await room.localParticipant.setMicrophoneEnabled(true).catch(() => {
          setMicEnabled(false);
        });
        if (initialVideo) {
          await room.localParticipant.setCameraEnabled(true).catch(() => {
            setCamEnabled(false);
          });
        }
        syncParticipants(room);
        setConnState('connected');
      } catch (err) {
        if (!active) return;
        setConnState('error');
        setError(
          err instanceof ApiRequestError
            ? err.message
            : err instanceof Error
              ? err.message
              : 'Unable to connect to call.',
        );
      }
    })();

    return () => {
      active = false;
      const sid = sessionIdRef.current;
      void room.disconnect();
      if (sid) {
        void apiRequest(`/api/v1/calls/${sid}/leave`, {
          method: 'POST',
          accessToken,
        }).catch(() => {});
      }
    };
  }, [accessToken, initialVideo, syncParticipants, target]);

  async function toggleMic() {
    const room = roomRef.current;
    if (!room) return;
    const next = !micEnabled;
    await room.localParticipant.setMicrophoneEnabled(next);
    setMicEnabled(next);
    syncParticipants(room);
    if (sessionId) {
      void apiRequest(`/api/v1/calls/${sessionId}/state`, {
        method: 'PATCH',
        accessToken,
        body: { isMuted: !next },
      }).catch(() => {});
    }
  }

  async function toggleCamera() {
    const room = roomRef.current;
    if (!room) return;
    const next = !camEnabled;
    await room.localParticipant.setCameraEnabled(next);
    setCamEnabled(next);
    syncParticipants(room);
    if (sessionId) {
      void apiRequest(`/api/v1/calls/${sessionId}/state`, {
        method: 'PATCH',
        accessToken,
        body: { isCameraOn: next },
      }).catch(() => {});
    }
  }

  async function toggleScreenShare() {
    const room = roomRef.current;
    if (!room) return;
    const next = !screenEnabled;
    try {
      await room.localParticipant.setScreenShareEnabled(next);
      setScreenEnabled(next);
      syncParticipants(room);
      if (sessionId) {
        void apiRequest(`/api/v1/calls/${sessionId}/state`, {
          method: 'PATCH',
          accessToken,
          body: { isScreenSharing: next },
        }).catch(() => {});
      }
    } catch {
      setScreenEnabled(false);
    }
  }

  async function handleHangup() {
    const sid = sessionIdRef.current;
    sessionIdRef.current = null;
    await roomRef.current?.disconnect();
    if (sid) {
      await apiRequest(`/api/v1/calls/${sid}/leave`, {
        method: 'POST',
        accessToken,
      }).catch(() => {});
    }
    onLeave();
  }

  const screenTile = tiles.find((t) => t.screenTrack !== null) ?? null;

  return (
    <div className="flex flex-1 flex-col bg-[#0e0b0a]">
      <div ref={audioContainerRef} className="hidden" />

      {/* Call Status Bar */}
      <div className="flex items-center justify-between border-b border-orange-500/15 bg-[#110d0b] px-4 py-2.5 text-xs">
        <div className="flex items-center gap-2">
          <Radio
            className={`size-4 ${
              connState === 'connected'
                ? 'text-emerald-400'
                : connState === 'reconnecting'
                  ? 'animate-pulse text-amber-400'
                  : connState === 'error'
                    ? 'text-rose-400'
                    : 'animate-pulse text-indigo-400'
            }`}
          />
          <span className="font-semibold text-zinc-100">{title}</span>
          <span className="text-zinc-400">
            {connState === 'connected'
              ? 'Connected'
              : connState === 'reconnecting'
                ? 'Reconnecting...'
                : connState === 'error'
                  ? 'Disconnected'
                  : 'Connecting...'}
          </span>
        </div>
        <span className="inline-flex items-center gap-1 text-zinc-400">
          <Users className="size-3.5" />
          {tiles.length}
        </span>
      </div>

      {/* Stage */}
      <div className="flex-1 overflow-y-auto p-4">
        {connState === 'error' ? (
          <div className="mx-auto mt-10 max-w-md rounded-xl border border-rose-500/30 bg-rose-500/10 p-6 text-center">
            <AlertCircle className="mx-auto mb-3 size-8 text-rose-400" />
            <h3 className="text-sm font-semibold text-zinc-100">Could not join call</h3>
            <p className="mt-1.5 text-xs text-rose-200">{error}</p>
            <Button onClick={onLeave} variant="secondary" size="sm" className="mt-4">
              Return to Chat
            </Button>
          </div>
        ) : connState === 'connecting' && tiles.length === 0 ? (
          <div className="flex h-full items-center justify-center gap-2 text-sm text-zinc-400">
            <Loader2 className="size-5 animate-spin text-indigo-400" />
            Connecting to LiveKit media room...
          </div>
        ) : (
          <div className="space-y-4">
            {screenTile?.screenTrack && (
              <div className="overflow-hidden rounded-xl border border-indigo-500/40 bg-black">
                <div className="bg-[#16181f] px-3 py-1.5 text-xs text-indigo-300">
                  {screenTile.name} is sharing their screen
                </div>
                <VideoTrackView track={screenTile.screenTrack} className="max-h-[420px] w-full object-contain" />
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {tiles.map((tile) => (
                <div
                  key={tile.identity}
                  className={`relative flex aspect-video flex-col items-center justify-center overflow-hidden rounded-xl border bg-[#16181f] ${
                    tile.isSpeaking ? 'border-emerald-500 ring-2 ring-emerald-500/30' : 'border-zinc-800'
                  }`}
                >
                  {tile.videoTrack ? (
                    <VideoTrackView
                      track={tile.videoTrack}
                      muted={tile.isLocal}
                      className="size-full object-cover"
                    />
                  ) : (
                    <UserAvatar
                      name={tile.name}
                      status={tile.isSpeaking ? 'online' : 'offline'}
                      showStatus={false}
                      size="lg"
                    />
                  )}

                  <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between rounded-md bg-black/60 px-2.5 py-1 text-xs backdrop-blur-xs">
                    <span className="truncate font-medium text-zinc-100">
                      {tile.name} {tile.isLocal ? '(You)' : ''}
                    </span>
                    {tile.isMuted ? (
                      <MicOff className="size-3.5 text-rose-400" />
                    ) : (
                      <Mic className="size-3.5 text-emerald-400" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="flex items-center justify-center gap-3 border-t border-zinc-800 bg-[#16181f] py-3">
        <Button
          size="icon"
          variant={micEnabled ? 'secondary' : 'destructive'}
          onClick={() => void toggleMic()}
          title={micEnabled ? 'Mute microphone' : 'Unmute microphone'}
          className="size-11 rounded-full"
        >
          {micEnabled ? <Mic className="size-5" /> : <MicOff className="size-5" />}
        </Button>

        <Button
          size="icon"
          variant={camEnabled ? 'default' : 'secondary'}
          onClick={() => void toggleCamera()}
          title={camEnabled ? 'Turn camera off' : 'Turn camera on'}
          className="size-11 rounded-full"
        >
          {camEnabled ? <Video className="size-5" /> : <VideoOff className="size-5" />}
        </Button>

        <Button
          size="icon"
          variant={screenEnabled ? 'default' : 'secondary'}
          onClick={() => void toggleScreenShare()}
          title={screenEnabled ? 'Stop screen share' : 'Share screen'}
          className="size-11 rounded-full"
        >
          {screenEnabled ? <MonitorOff className="size-5" /> : <Monitor className="size-5" />}
        </Button>

        <Button
          size="icon"
          variant="destructive"
          onClick={() => void handleHangup()}
          title="Leave call"
          className="size-11 rounded-full"
        >
          <PhoneOff className="size-5" />
        </Button>
      </div>
    </div>
  );
}

function VideoTrackView({
  track,
  muted = false,
  className,
}: {
  track: Track;
  muted?: boolean;
  className?: string;
}) {
  const ref = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  return <video ref={ref} autoPlay playsInline muted={muted} className={className} />;
}
