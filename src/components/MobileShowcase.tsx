import React, { useState } from 'react';
import { motion } from 'motion/react';
import { Monitor, X } from 'lucide-react';

// Shown on phones instead of the studio: a notice plus a guided tour of the desktop app
const CHAPTERS = [
  {
    label: 'Start',
    heading: 'See your house before you build it',
    pages: [
      {
        image: '/guide/signin.webp',
        title: 'Get started in seconds',
        text: 'Sign in with Google or email, or continue as a guest and start right away.',
      },
      {
        image: '/guide/templates.webp',
        title: 'Never start from a blank page',
        text: 'Load a ready-made villa, loft, office or family home, then change it your way.',
      },
    ],
  },
  {
    label: 'Design',
    heading: 'Draw it exactly your way',
    pages: [
      {
        image: '/guide/blueprint.webp',
        title: 'Draw your floor plan',
        text: 'Add a room with one click, or draw walls, doors and windows on the grid.',
      },
      {
        image: '/guide/villa.webp',
        title: 'Full home, room by room',
        text: 'Bedrooms, kitchen, garage and even a pool, with the area shown inside each room.',
      },
      {
        image: '/guide/furniture.webp',
        title: 'Furnish every room',
        text: 'Pick sofas, beds and more from the catalog. Use layers to show or hide parts of the plan.',
      },
      {
        image: '/guide/plot.webp',
        title: 'Fit it to your plot',
        text: 'Enter your plot size, road side and setbacks. Coverage and floor area ratio are worked out for you.',
      },
    ],
  },
  {
    label: 'AI',
    heading: 'Let AI help you',
    pages: [
      {
        image: '/guide/generator.webp',
        title: 'Describe your dream home',
        text: 'Type what you want, or pick a sample, and the AI Generator makes an editable plan.',
      },
      {
        image: '/guide/aria.webp',
        title: 'Ask ARIA, or just speak',
        text: 'Get design advice from ARIA. Sign in to change the plan with your voice.',
      },
    ],
  },
  {
    label: 'See it',
    heading: 'Watch it come to life',
    pages: [
      {
        image: '/guide/realistic.webp',
        title: 'Realistic view',
        text: 'See floor materials and colors on your plan with one click.',
      },
      {
        image: '/guide/night.webp',
        title: 'Night view',
        text: 'Check how your home looks with the lights on. Sketch, X-Ray and Wireframe styles are there too.',
      },
      {
        image: '/guide/hologram.webp',
        title: 'Your home in 3D',
        text: 'Turn the model around and look at it from any side.',
      },
      {
        image: '/guide/walkthrough.webp',
        title: 'Walk inside before it is built',
        text: 'Start the walkthrough and move through the rooms with your keyboard.',
      },
    ],
  },
  {
    label: 'Plan',
    heading: 'Know the numbers',
    pages: [
      {
        image: '/guide/areas.webp',
        title: 'Every area, calculated',
        text: 'Carpet area, built-up area and the size of each room, in metres or feet.',
      },
      {
        image: '/guide/cost.webp',
        title: 'Rough cost and materials',
        text: 'Estimates for bricks, cement, steel and paint, with a cost table in your currency.',
      },
      {
        image: '/guide/vastu.webp',
        title: 'Vastu check',
        text: 'Get a score and room-by-room Vastu suggestions.',
      },
    ],
  },
  {
    label: 'Share',
    heading: 'Take it with you',
    pages: [
      {
        image: '/guide/export.webp',
        title: 'Export your plan',
        text: 'Download it as a sharp PNG picture or an SVG drawing to show your family or builder.',
      },
    ],
  },
];

const PAGES = CHAPTERS.flatMap((c) => c.pages);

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

        <div className="pt-2">
          <h1 className="font-bebas text-4xl leading-[1.05] tracking-wide">
            Design your home.
            <br />
            <span className="text-[#4fc3f7]">Walk through it in 3D.</span>
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-400">
            Floor plans, furniture, AI help, 3D views and cost estimates in one studio. Here is the full tour.
          </p>
        </div>

        {CHAPTERS.map((chapter) => (
          <section key={chapter.label} aria-label={chapter.heading} className="flex flex-col gap-4">
            <div className="pt-3 border-t border-[#1e293b]">
              <div className="text-[11px] font-dm-mono uppercase tracking-widest text-amber-400">{chapter.label}</div>
              <h2 className="text-xl font-bold">{chapter.heading}</h2>
            </div>
            {chapter.pages.map((p) => {
              const i = PAGES.indexOf(p);
              return (
                <motion.article
                  key={p.title}
                  initial={{ opacity: 0, y: 48, rotateX: 18, transformPerspective: 800 }}
                  whileInView={{ opacity: 1, y: 0, rotateX: 0, transformPerspective: 800 }}
                  viewport={{ once: false, amount: 0.25 }}
                  transition={{ duration: 0.6, ease: 'easeOut' }}
                  className="rounded-2xl border border-[#1e293b] bg-[#111827] overflow-hidden"
                >
                  <button type="button" onClick={() => setZoomed(p.image)} className="block w-full overflow-hidden">
                    <img
                      src={p.image}
                      alt={`${p.title} on desktop`}
                      width={1280}
                      height={720}
                      loading={i > 1 ? 'lazy' : 'eager'}
                      className="guide-motion w-full h-auto"
                    />
                  </button>
                  <div className="p-4">
                    <div className="text-[11px] font-dm-mono text-slate-500">
                      STEP {i + 1} OF {PAGES.length}
                    </div>
                    <h3 className="mt-1 text-lg font-bold">{p.title}</h3>
                    <p className="mt-1 text-sm leading-relaxed text-slate-400">{p.text}</p>
                  </div>
                </motion.article>
              );
            })}
          </section>
        ))}

        <div className="rounded-2xl border border-cyan-500/40 bg-cyan-500/10 p-5 text-center">
          <div className="font-bebas text-3xl tracking-wide">Ready to design yours?</div>
          <p className="mt-1 text-sm text-slate-300">Open SS Design Studio on your computer and start your first plan.</p>
        </div>

        <p className="text-center text-xs text-slate-500">Tap a picture to enlarge it.</p>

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
