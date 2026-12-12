import { useEffect, useState } from 'react';
import {
  Disc3,
  Flame,
  Pause,
  Play,
  Search,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume1,
  Volume2,
} from 'lucide-react';
import { executeLaptopAction, fetchSpotifyNowPlaying } from '../services/laptopAgentClient';
import type { JarvisConfig, NowPlayingResponse } from '../types/jarvis';

interface MusicDeckWidgetProps {
  config: JarvisConfig;
  laptopOnline: boolean;
  onToast: (msg: string, tone?: 'info' | 'ok' | 'warn' | 'err') => void;
}

export function MusicDeckWidget({
  config,
  laptopOnline,
  onToast,
}: MusicDeckWidgetProps) {
  const [nowPlaying, setNowPlaying] = useState<NowPlayingResponse | null>(null);
  const [songQuery, setSongQuery] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!laptopOnline || !config.localAgent) {
      setNowPlaying(null);
      return;
    }
    let active = true;
    const poll = async () => {
      const data = await fetchSpotifyNowPlaying(config);
      if (active && data) setNowPlaying(data);
    };
    void poll();
    const id = window.setInterval(() => void poll(), 4000);
    return () => {
      active = false;
      window.clearInterval(id);
    };
  }, [config, laptopOnline]);

  const runSpotify = async (parameters: Record<string, unknown>) => {
    if (!laptopOnline) {
      onToast('Connect Windows Laptop Agent (8000) to control Spotify', 'warn');
      return;
    }
    setBusy(true);
    try {
      const res = await executeLaptopAction(config, {
        tool_name: 'laptop_spotify_control',
        parameters,
      });
      if (res.output) onToast(res.output, 'ok');
      const updated = await fetchSpotifyNowPlaying(config);
      if (updated) setNowPlaying(updated);
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Spotify command failed', 'err');
    } finally {
      setBusy(false);
    }
  };

  const trackTitle = nowPlaying?.playing
    ? nowPlaying.title
    : nowPlaying?.spotify_running
      ? 'Spotify Paused'
      : laptopOnline
        ? 'Spotify Standby'
        : 'Laptop Agent Offline';

  const trackArtist = nowPlaying?.playing
    ? nowPlaying.artist
    : laptopOnline
      ? 'Pending Work Completion @261213.8 ready'
      : 'Start Windows Engine (port 8000)';

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 9 }}>
      <div className="card" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 12,
            background: 'rgba(var(--accent-rgb), 0.16)',
            border: '1px solid rgba(var(--accent-rgb), 0.45)',
            display: 'grid',
            placeItems: 'center',
            color: 'var(--accent)',
            flexShrink: 0,
            animation: nowPlaying?.playing ? 'spinSlow 5s linear infinite' : undefined,
          }}
        >
          <Disc3 size={20} />
        </div>

        <div style={{ minWidth: 0, flex: 1 }}>
          <div
            style={{
              fontSize: 13,
              fontWeight: 700,
              color: '#fff',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {trackTitle}
          </div>
          <div
            style={{
              fontSize: 11,
              color: 'var(--muted)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {trackArtist}
          </div>
        </div>

        {nowPlaying?.playing && (
          <div className="eq-bars" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>

      {/* Transport & Hardware Controls */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 5 }}>
        <button
          type="button"
          className="ops-btn"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: 'previous' })}
          title="Previous Track"
        >
          <SkipBack size={14} />
        </button>
        <button
          type="button"
          className="ops-btn hw-key-accent"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: nowPlaying?.playing ? 'pause' : 'play' })}
          title={nowPlaying?.playing ? 'Pause' : 'Play'}
        >
          {nowPlaying?.playing ? <Pause size={14} /> : <Play size={14} />}
        </button>
        <button
          type="button"
          className="ops-btn"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: 'next' })}
          title="Next Track"
        >
          <SkipForward size={14} />
        </button>
        <button
          type="button"
          className="ops-btn"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: 'shuffle' })}
          title="Toggle Shuffle"
        >
          <Shuffle size={14} />
        </button>
        <button
          type="button"
          className="ops-btn"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: 'volume_down' })}
          title="Volume Down"
        >
          <Volume1 size={14} />
        </button>
        <button
          type="button"
          className="ops-btn"
          style={{ padding: 7, display: 'grid', placeItems: 'center' }}
          disabled={busy}
          onClick={() => void runSpotify({ action: 'volume_up' })}
          title="Volume Up"
        >
          <Volume2 size={14} />
        </button>
      </div>

      {/* Play Any Song */}
      <form
        style={{ display: 'flex', gap: 6 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (!songQuery.trim()) return;
          void runSpotify({ action: 'play_song', query: songQuery.trim() });
          setSongQuery('');
        }}
      >
        <input
          className="field"
          value={songQuery}
          onChange={(e) => setSongQuery(e.target.value)}
          placeholder="Play any song on Spotify..."
          style={{ fontSize: 12, padding: '6px 9px' }}
        />
        <button type="submit" className="btn-pill" disabled={busy || !songQuery.trim()}>
          <Search size={13} />
        </button>
      </form>

      {/* 1-Tap Play My Playlist */}
      <button
        type="button"
        className="btn-pill on"
        style={{ justifyContent: 'center', fontSize: 11.5 }}
        disabled={busy}
        onClick={() =>
          void runSpotify({
            action: 'play_my_playlist',
            playlist: 'Pending Work Completion @261213.8',
          })
        }
      >
        <Flame size={13} /> Play My Playlist (Pending Work Completion)
      </button>
    </div>
  );
}
