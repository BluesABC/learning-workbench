'use client';
import { useEffect, useRef, useState } from 'react';
export function Atmosphere() {
  const selection = useRef<HTMLSelectElement>(null);
  const [playing, setPlaying] = useState(false);
  const [motion, setMotion] = useState(true);
  const audio = useRef<AudioContext | null>(null);
  useEffect(() => {
    const value = document.documentElement.dataset.scene;
    if (selection.current && value) selection.current.value = value;
    const paused = document.documentElement.dataset.motion === 'paused';
    const frame = requestAnimationFrame(() => setMotion(!paused));
    const stop = () => {
      if (document.hidden) {
        void audio.current?.close();
        audio.current = null;
        setPlaying(false);
      }
    };
    document.addEventListener('visibilitychange', stop);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', stop);
      void audio.current?.close();
    };
  }, []);
  async function toggle() {
    if (audio.current) {
      await audio.current.close();
      audio.current = null;
      setPlaying(false);
      return;
    }
    const ctx = new AudioContext();
    audio.current = ctx;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < channel.length; i++) channel[i] = Math.random() * 2 - 1;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    const gain = ctx.createGain();
    gain.gain.value = 0.06;
    source.connect(filter).connect(gain).connect(ctx.destination);
    source.start();
    await ctx.resume();
    setPlaying(true);
  }
  return (
    <details className="atmosphere-control relative text-sm">
      <summary className="cursor-pointer text-emerald-800">氛围</summary>
      <div className="absolute right-0 z-20 mt-3 w-52 space-y-4 rounded-xl border border-stone-200 bg-white p-4 shadow-lg">
        <label className="block">
          场景
          <select
            aria-label="场景"
            defaultValue="forest"
            ref={selection}
            onChange={(e) => {
              document.documentElement.dataset.scene = e.target.value;
              try {
                localStorage.setItem('learning-scene', e.target.value);
              } catch {}
            }}
            className="mt-2 block w-full rounded border p-2"
          >
            <option value="forest">热带雨林</option>
            <option value="rain">下雨天</option>
            <option value="paper">明亮书桌</option>

            <option value="snow">雪日</option>
          </select>
        </label>
        <button
          type="button"
          aria-pressed={motion}
          onClick={() => {
            const next = !motion;
            setMotion(next);
            document.documentElement.dataset.motion = next ? 'on' : 'paused';
            try {
              localStorage.setItem('learning-motion', next ? 'on' : 'paused');
            } catch {}
          }}
          className="scene-motion-toggle"
        >
          {motion ? '暂停场景动效' : '开启场景动效'}
        </button>
        <button
          type="button"
          onClick={() => toggle().catch(() => setPlaying(false))}
          className="rounded bg-stone-100 p-2"
        >
          {playing ? '关闭白噪音' : '播放环境白噪音'}
        </button>
        <p className="text-xs text-stone-500">切换到其他标签页或应用时自动停止播放。</p>
      </div>
    </details>
  );
}
