import React, { useEffect, useState } from 'react';

// The same studio screenshots the phone guide uses
const MODELS = [
  { image: '/guide/hologram.webp', label: '3D hologram', text: 'Turn your home around in 3D and see it from every side.' },
  { image: '/guide/villa.webp', label: 'Full villa plan', text: 'Plan the whole home room by room, with every area worked out.' },
  { image: '/guide/realistic.webp', label: 'Realistic view', text: 'See floor materials and colours on your plan in one click.' },
  { image: '/guide/night.webp', label: 'Night view', text: 'Check how your home looks with the lights on.' },
  { image: '/guide/walkthrough.webp', label: 'Walkthrough', text: 'Walk through the rooms before anything is built.' },
];

// Milliseconds: the card arrives, its text is typed, read, then erased quickly
const ARRIVE = 700;
const TYPE = 38;
const READ = 2200;
const ERASE = 12;

interface HomePageProps {
  onStart: () => void;
}

export const HomePage: React.FC<HomePageProps> = ({ onStart }) => {
  const [front, setFront] = useState(0);

  const [typed, setTyped] = useState('');

  useEffect(() => {
    const { text } = MODELS[front];
    let length = 0;
    let erasing = false;
    let timer: number;
    const step = () => {
      length += erasing ? -1 : 1;
      setTyped(text.slice(0, length));
      if (!erasing && length === text.length) {
        erasing = true;
        timer = window.setTimeout(step, READ);
      } else if (erasing && length === 0) {
        setFront((i) => (i + 1) % MODELS.length);
      } else {
        timer = window.setTimeout(step, erasing ? ERASE : TYPE);
      }
    };
    timer = window.setTimeout(step, ARRIVE);
    return () => window.clearTimeout(timer);
  }, [front]);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#eef1ec] text-[#1e2b25] font-inter">
      {/* Background: the models turn past one another in 3D */}
      <div aria-hidden="true" className="home-stage absolute inset-y-0 right-0 w-full md:w-[62%] opacity-25 md:opacity-100">
        <div className="home-float absolute inset-0">
          {MODELS.map((m, i) => {
            const depth = (i - front + MODELS.length) % MODELS.length;
            // The card that just left the front sweeps out to the right before rejoining the back
            const leaving = depth === MODELS.length - 1;
            return (
              <figure
                key={m.image}
                className="home-card absolute left-[54%] top-1/2 w-[min(84%,760px)] rounded-2xl overflow-hidden shadow-2xl shadow-[#1e2b25]/30"
                style={{
                  transform: leaving
                    ? 'translate(-20%, -30%) translateZ(160px) rotateY(-32deg)'
                    : `translate(-50%, -50%) translate(${depth * 7}%, ${-depth * 13}%) translateZ(${-depth * 170}px) rotateY(-18deg) rotateX(4deg)`,
                  opacity: leaving ? 0 : 1 - depth * 0.22,
                  zIndex: MODELS.length - depth,
                }}
              >
                <img src={m.image} alt="" width={1280} height={720} className="block w-full h-auto" />
                <figcaption className="absolute left-3 bottom-3 rounded-md bg-[#1e2b25]/85 px-2.5 py-1 text-xs font-semibold text-white">
                  {m.label}
                </figcaption>
              </figure>
            );
          })}
        </div>
      </div>

      {/* Keeps the text readable where the pictures pass behind it */}
      <div className="pointer-events-none absolute inset-y-0 left-0 w-full md:w-1/2 bg-gradient-to-r from-[#eef1ec] via-[#eef1ec]/70 to-transparent" />

      {/* Typed description under the front picture */}
      <p
        aria-hidden="true"
        className="absolute z-10 right-0 w-full md:w-[62%] bottom-6 md:bottom-auto md:top-[calc(50%+min(16vw,240px))] px-8 text-center text-balance font-grotesk font-bold text-base lg:text-xl"
      >
        {typed}
        <span className="typing-caret" />
      </p>

      <main className="relative z-10 h-full flex flex-col justify-center px-8 sm:px-14 lg:px-20 max-w-2xl">
        <h1 className="font-grotesk font-bold text-5xl sm:text-6xl lg:text-7xl leading-[1.05] tracking-tight">
          SS Design
          <br />
          Studio
        </h1>
        <p className="mt-7 max-w-xs text-xl leading-snug">Design Your Space the Way You Imagine It</p>
        <button
          type="button"
          onClick={onStart}
          className="mt-8 self-start rounded-md bg-[#3b5d48] hover:bg-[#2f4b3a] px-6 py-3 text-sm font-bold text-white cursor-pointer transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3b5d48]"
        >
          Start Design →
        </button>
      </main>
    </div>
  );
};
