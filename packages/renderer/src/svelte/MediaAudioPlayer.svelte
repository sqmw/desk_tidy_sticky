<script lang="ts">
  import { formatMediaDuration } from '../media/model.js';
  import { MEDIA_ICONS } from './media-icons.js';

  let {
    src,
    title,
    meta = '',
    initialDuration = 0,
    onDuration = () => {},
    onError = () => {},
  }: {
    src: string;
    title: string;
    meta?: string;
    initialDuration?: number;
    onDuration?: (seconds: number) => void;
    onError?: () => void;
  } = $props();

  let audioEl = $state<HTMLAudioElement>();
  let playing = $state(false);
  let muted = $state(false);
  let currentTime = $state(0);
  let duration = $state(0);

  const effectiveDuration = $derived(duration > 0 ? duration : initialDuration > 0 ? initialDuration : 0);
  const progressPct = $derived(effectiveDuration > 0 ? Math.min(100, (currentTime / effectiveDuration) * 100) : 0);

  $effect(() => {
    void src;
    playing = false;
    currentTime = 0;
    duration = 0;
  });

  function togglePlay() {
    if (!audioEl) return;
    if (playing) {
      audioEl.pause();
    } else {
      void audioEl.play().catch(() => { playing = false; });
    }
  }

  function seek(event: Event) {
    if (!audioEl || !effectiveDuration) return;
    const next = Number((event.currentTarget as HTMLInputElement).value);
    if (Number.isFinite(next)) {
      audioEl.currentTime = next;
      currentTime = next;
    }
  }

  function toggleMute() {
    if (!audioEl) return;
    muted = !muted;
    audioEl.muted = muted;
  }
</script>

<div class="audio-player">
  <audio
    bind:this={audioEl}
    preload="metadata"
    {src}
    aria-label={title}
    onplay={() => { playing = true; }}
    onpause={() => { playing = false; }}
    onended={() => { playing = false; currentTime = 0; }}
    ontimeupdate={() => { if (audioEl) currentTime = audioEl.currentTime; }}
    onloadedmetadata={() => {
      if (audioEl && Number.isFinite(audioEl.duration) && audioEl.duration > 0) {
        duration = audioEl.duration;
        onDuration(audioEl.duration);
      }
    }}
    onerror={onError}
  ></audio>

  <div class="audio-top">
    <span class="audio-tile" aria-hidden="true">
      <svg viewBox="0 0 16 16" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">
        {#each MEDIA_ICONS.audio as d}<path {d} />{/each}
      </svg>
    </span>
    <div class="audio-info">
      <div class="audio-name" {title}>{title}</div>
      {#if meta}<div class="audio-meta">{meta}</div>{/if}
    </div>
  </div>

  <div class="audio-controls">
    <button
      type="button"
      class="play-btn"
      aria-label={playing ? '暂停音频' : '播放音频'}
      onclick={togglePlay}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
        {#each playing ? MEDIA_ICONS.pause : MEDIA_ICONS.play as d}<path {d} />{/each}
      </svg>
    </button>

    <input
      type="range"
      class="seek"
      aria-label="播放进度"
      min="0"
      max={effectiveDuration || 100}
      step="0.1"
      value={currentTime}
      disabled={!effectiveDuration}
      style:--renderer-audio-pct="{progressPct}%"
      oninput={seek}
    />

    <span class="time" aria-hidden="true">
      {formatMediaDuration(currentTime)} / {formatMediaDuration(effectiveDuration)}
    </span>

    <button
      type="button"
      class="mute-btn"
      aria-label={muted ? '取消静音' : '静音'}
      aria-pressed={muted}
      onclick={toggleMute}
    >
      <svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        {#each muted ? MEDIA_ICONS.muted : MEDIA_ICONS.volume as d}<path {d} />{/each}
      </svg>
    </button>
  </div>
</div>

<style>
  .audio-player {
    display: flex;
    flex-direction: column;
    gap: 10px;
    min-width: 0;
  }
  .audio-top {
    display: flex;
    align-items: center;
    gap: 10px;
    min-width: 0;
  }
  .audio-tile {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: max(6px, calc(var(--renderer-radius, 8px) - 1px));
    background: color-mix(in srgb, var(--renderer-accent, #2f6b4e) 14%, var(--renderer-surface, #fff));
    color: var(--renderer-accent, #2f6b4e);
  }
  .audio-info {
    flex: 1;
    min-width: 0;
  }
  .audio-name {
    font-size: 13.5px;
    font-weight: 550;
    color: var(--renderer-heading, inherit);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .audio-meta {
    margin-top: 2px;
    font-size: 11.5px;
    color: var(--renderer-text-muted, #5f7063);
    font-variant-numeric: tabular-nums;
  }
  .audio-controls {
    display: flex;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .play-btn,
  .mute-btn {
    appearance: none;
    -webkit-appearance: none;
    flex: none;
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    cursor: pointer;
    transition: background 0.12s, color 0.12s, transform 0.1s;
  }
  .play-btn {
    width: 30px;
    height: 30px;
    border-radius: 999px;
    background: var(--renderer-accent, #2f6b4e);
    color: var(--renderer-surface, #fff);
  }
  .play-btn:hover {
    filter: brightness(1.06);
  }
  .play-btn:active {
    transform: scale(0.95);
  }
  .mute-btn {
    width: 26px;
    height: 26px;
    border-radius: 6px;
    background: transparent;
    color: var(--renderer-text-muted, #5f7063);
  }
  .mute-btn:hover {
    background: var(--renderer-hover, #edf3eb);
    color: var(--renderer-text, #2c3e35);
  }
  .seek {
    flex: 1;
    min-width: 60px;
    height: 4px;
    margin: 0;
    appearance: none;
    -webkit-appearance: none;
    border-radius: 999px;
    background: linear-gradient(
      to right,
      var(--renderer-accent, #2f6b4e) 0%,
      var(--renderer-accent, #2f6b4e) var(--renderer-audio-pct, 0%),
      color-mix(in srgb, var(--renderer-border, #dce4d8) 92%, transparent) var(--renderer-audio-pct, 0%),
      color-mix(in srgb, var(--renderer-border, #dce4d8) 92%, transparent) 100%
    );
    cursor: pointer;
  }
  .seek:disabled {
    opacity: 0.45;
    cursor: default;
  }
  .seek::-webkit-slider-thumb {
    -webkit-appearance: none;
    width: 12px;
    height: 12px;
    border-radius: 999px;
    background: var(--renderer-accent, #2f6b4e);
    border: 2px solid var(--renderer-surface-elevated, #fff);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
  .seek::-moz-range-thumb {
    width: 12px;
    height: 12px;
    border-radius: 999px;
    background: var(--renderer-accent, #2f6b4e);
    border: 2px solid var(--renderer-surface-elevated, #fff);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  }
  .time {
    flex: none;
    font-size: 11px;
    color: var(--renderer-text-muted, #5f7063);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .play-btn:focus-visible,
  .mute-btn:focus-visible,
  .seek:focus-visible {
    outline: 2px solid var(--renderer-accent, #2f6b4e);
    outline-offset: 2px;
  }
</style>
