import { ChevronDown } from 'lucide-react';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const TOOLS = [
  { id: 'home', testId: 'link-toolbox-home', title: 'CNC Toolbox', href: '/', description: 'Choose a CNC workflow' },
  { id: 'grid', testId: 'link-grid-generator', title: 'Feed and Speed Grid Generator', href: '/grid-generator/', description: 'Quickly create a feeds and speeds test grid to help dial-in your settings' },
  { id: 'halftone', testId: 'link-halftone', title: 'Halftone Generator', href: '/halftone', description: 'Image to V-bit hole pattern' },
  { id: 'vector', testId: 'link-vector-pattern', title: 'Vector Pattern Tool', href: '/vector-pattern/', description: 'Draw, repeat and trim stroke paths' },
  { id: 'spoilboard', testId: 'link-spoilboard-generator', title: 'Spoilboard Generator', href: '/spoilboard-generator/', description: 'Plan strips, tracks and holes; export CAD/CAM vectors' },
] as const;

export function ToolSwitcher({ current, className = '' }: { current: 'grid' | 'halftone' | 'spoilboard'; className?: string }) {
  const selected = TOOLS.find((tool) => tool.id === current)!;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          data-testid="button-tools"
          aria-label="Choose Only CNCs tool"
          className={`flex min-w-0 items-center gap-1.5 h-8 px-1 sm:px-2.5 text-[12px] text-[#c4ced7] border border-transparent hover:border-[#262c35] rounded-[2px] transition-colors ${className}`}
        >
          <span className="text-[#5f6c78]">Tools</span>
          <span className="hidden md:inline"> / {selected.title}</span>
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#5f6c78]" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64 rounded-[3px] border-[#262c35] bg-[#101317]">
        <DropdownMenuLabel className="text-[10px] uppercase tracking-[0.14em] text-[#5f6c78]">Only CNCs tools</DropdownMenuLabel>
        {TOOLS.map((tool) => tool.id === current ? (
          <DropdownMenuItem key={tool.id} data-testid={tool.testId} aria-current="page" className="flex flex-col items-start gap-0.5">
            <span className="text-[12.5px] text-[#00b9b3]">{tool.title}</span>
            <span className="text-[10.5px] text-[#5f6c78]">Current tool</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem key={tool.id} asChild>
            <a data-testid={tool.testId} href={tool.href} className="flex flex-col items-start gap-0.5 cursor-pointer">
              <span className="text-[12.5px]">{tool.title}</span>
              <span className="text-[10.5px] text-[#5f6c78]">{tool.description}</span>
            </a>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
