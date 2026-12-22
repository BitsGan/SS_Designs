import React, { useState } from 'react';
import { Monitor, X } from 'lucide-react';

// Shown on phones instead of the studio: a notice plus a guided tour of the desktop app
const PAGES = [
  {
    image: '/guide/signin.webp',
    title: 'Sign in',
    text: 'Open the link on a computer. Sign in with Google or email, or continue as a guest.',
  },
  {
    image: '/guide/blueprint.webp',
    title: 'Draw your floor plan',
    text: 'Pick a tool on the left or add a room preset on the right. Drag on the grid to draw.',
  },
  {
    image: '/guide/realistic.webp',
    title: 'Realistic view',
    text: 'Switch to Realistic at the top to see floor materials and colors.',
  },
  {
    image: '/guide/hologram.webp',
    title: '3D view and walkthrough',
    text: 'Choose 3D Hologram to rotate the model, or start a first-person walkthrough.',
  },
  {
    image: '/guide/generator.webp',
    title: 'AI Generator',
    text: 'Describe the house you want, or pick a sample, and get an editable plan.',
  },
  {
    image: '/guide/aria.webp',
    title: 'ARIA assistant and voice',
    text: 'Ask ARIA for design help, or turn on voice control to edit the plan by speaking.',
  },
];

export const MobileShowcase: React.FC = () => {
  const [zoomed, setZoomed] = useState<string | null>(null);

  return (
    <div className="h-[100dvh] overflow-y-auto bg-[#0d1117] text-slate-100 font-dm-sans">
      <div className="max-w-md mx-auto px-5 py-6 flex flex-col gap-5">
        <header className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-gradient-to-br from-cyan-400 to-blue-600 flex items-center justify-center font-bebas text-xl text-[#0d1117]">
            SS
          </div>
          <span className="font-bebas text-2xl tracking-wider text-[#4fc3f7]">SS Design Studio</span>
        </header>

        <p className="flex items-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2.5 text-sm text-amber-200">
          <Monitor className="w-4 h-4 shrink-0" />
          This doesn't work on mobile. Please open it on a computer.
        </p>

        <section aria-label="How it works" className="flex flex-col gap-4">
          {PAGES.map((p, i) => (
            <article key={p.title} className="rounded-2xl border border-[#1e293b] bg-[#111827] overflow-hidden">
              <button type="button" onClick={() => setZoomed(p.image)} className="block w-full">
                <img
                  src={p.image}
                  alt={`${p.title} on desktop`}
                  width={1280}
                  height={720}
                  loading={i > 1 ? 'lazy' : 'eager'}
                  className="w-full h-auto"
                />
              </button>
              <div className="p-4">
                <div className="text-[11px] font-dm-mono text-slate-500">
                  STEP {i + 1} OF {PAGES.length}
                </div>
                <h2 className="mt-1 text-lg font-bold">{p.title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-slate-400">{p.text}</p>
              </div>
            </article>
          ))}
          <p className="text-center text-xs text-slate-500">Tap a picture to enlarge it.</p>
        </section>

        <footer className="text-center text-[11px] text-slate-600">Developed by SS Developments</footer>
      </div>

      {zoomed && (
        // The picture is wider than the phone, so it can be panned sideways
        <div className="fixed inset-0 z-50 bg-black/95 flex items-center overflow-auto" onClick={() => setZoomed(null)}>
          <img src={zoomed} alt="Enlarged desktop screen" className="max-w-none w-[220vw] m-auto" />
          <button type="button" aria-label="Close" className="fixed top-4 right-4 p-2 rounded-full bg-slate-800">
            <X className="w-5 h-5" />
          </button>
        </div>
      )}
    </div>
  );
};
