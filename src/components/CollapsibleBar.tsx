import React from 'react';
import { ChevronUp, ChevronDown } from 'lucide-react';
import { sound } from '../utils/audio';

/** A horizontal bar with a hide button at its right end. */
export const CollapsibleBar: React.FC<{
  label: string;
  onHide: () => void;
  children: React.ReactNode;
}> = ({ label, onHide, children }) => (
  <div className="flex items-stretch shrink-0">
    <div className="flex-1 min-w-0 flex flex-col [&>*]:flex-1">{children}</div>
    <button
      type="button"
      onClick={() => {
        sound.playClick();
        onHide();
      }}
      className="w-8 shrink-0 flex items-center justify-center bg-[#111827] border-b border-l border-[#1e293b] text-slate-400 hover:text-[#4fc3f7] hover:bg-[#1e293b] cursor-pointer transition-colors"
      title={`Hide ${label}`}
      aria-label={`Hide ${label}`}
    >
      <ChevronUp className="w-4 h-4" />
    </button>
  </div>
);

/** Small tabs along the top of the workspace that bring hidden bars back. */
export const HiddenBarTabs: React.FC<{
  bars: { label: string; hidden: boolean; onShow: () => void }[];
}> = ({ bars }) => {
  const hidden = bars.filter((bar) => bar.hidden);
  if (hidden.length === 0) return null;
  return (
    <div className="absolute top-0 left-1/2 -translate-x-1/2 z-30 flex gap-1 select-none">
      {hidden.map((bar) => (
        <button
          key={bar.label}
          type="button"
          onClick={() => {
            sound.playClick();
            bar.onShow();
          }}
          className="flex items-center gap-1 px-2.5 py-1 rounded-b-lg bg-[#111827]/95 border border-t-0 border-[#1e293b] text-[10px] font-dm-mono text-slate-400 hover:text-[#4fc3f7] shadow-lg cursor-pointer transition-colors whitespace-nowrap"
          title={`Show ${bar.label}`}
          aria-label={`Show ${bar.label}`}
        >
          <ChevronDown className="w-3 h-3" />
          {bar.label}
        </button>
      ))}
    </div>
  );
};
