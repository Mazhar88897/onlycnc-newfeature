import { ChevronDown, Home } from 'lucide-react';
import onlyCncsLogo from '@/assets/grid-generator-logo.webp';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

const TOOLS = [
  { id: 'home', testId: 'link-toolbox-home', title: 'CNC Toolbox', href: '/', description: 'Choose a CNC workflow', output: '' },
  { id: 'grid', testId: 'link-grid-generator', title: 'Feed and Speed Grid Generator', href: '/grid-generator/', description: 'Quickly create a feeds and speeds test grid to help dial-in your settings', output: 'G-code' },
  { id: 'halftone', testId: 'link-halftone', title: 'Halftone Generator', href: '/halftone', description: 'Image to V-bit hole pattern', output: 'SVG' },
  { id: 'vector', testId: 'link-vector-pattern', title: 'Vector Pattern Tool', href: '/vector-pattern/', description: 'Draw, repeat and trim stroke paths', output: 'SVG' },
  { id: 'spoilboard', testId: 'link-spoilboard-generator', title: 'Spoilboard Generator', href: '/spoilboard-generator/', description: 'Plan strips, tracks and holes; export CAD/CAM vectors', output: 'SVG' },
] as const;

export function BrandWordmark() {
  return (
    <a
      href="/"
      aria-label="Only CNCs toolbox home"
      data-testid="link-brand-home"
      className="flex shrink-0 items-center rounded-[2px] focus-visible:outline focus-visible:outline-1 focus-visible:outline-[#00b9b3]"
    >
      <img
        src={onlyCncsLogo}
        alt="Only CNCs — Making CNC Easy"
        data-testid="text-wordmark"
        className="h-9 sm:h-10 w-auto shrink-0 select-none object-contain"
      />
    </a>
  );
}

export function ToolSwitcher({ current, className = '' }: { current: 'grid' | 'halftone' | 'spoilboard'; className?: string }) {
  const selected = TOOLS.find((tool) => tool.id === current)!;
  return (
    <div className={`flex min-w-0 items-center gap-1.5 sm:gap-2 ${className}`}>
      <a
        href="/"
        data-testid="button-home"
        aria-label="Toolbox home"
        title="Back to CNC Toolbox home"
        className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[2px] border border-transparent px-2 text-[12px] text-[#9aa6b2] transition-colors hover:border-[#262c35] hover:text-[#e3e9ee]"
      >
        <Home className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span className="hidden sm:inline">Home</span>
      </a>
      <span className="h-4 w-px bg-[#262c35] shrink-0" aria-hidden="true" />
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            data-testid="button-tools"
            aria-label="Choose Only CNCs tool"
            className="flex min-w-0 items-center gap-1.5 h-8 px-1.5 sm:px-2.5 text-[12px] text-[#d6dee5] border border-transparent hover:border-[#262c35] rounded-[2px] transition-colors"
          >
            <span className="text-[#8b98a5]">Tools</span>
            <span className="hidden md:inline truncate">/ {selected.title}</span>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8b98a5]" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-72 rounded-[3px] border-[#262c35] bg-[#101317]">
          <DropdownMenuLabel className="text-[10.5px] uppercase tracking-[0.14em] text-[#8b98a5]">Only CNCs tools</DropdownMenuLabel>
          {TOOLS.map((tool, index) => (
            <div key={tool.id}>
              {index > 0 && <DropdownMenuSeparator className="bg-[#262c35]" />}
              {tool.id === current ? (
                <DropdownMenuItem data-testid={tool.testId} aria-current="page" className="flex flex-col items-start gap-0.5">
                  <div className="flex w-full items-center justify-between gap-2">
                    <span className="text-[12.5px] font-medium text-[#00d2ca]">{tool.title}</span>
                    {tool.output && <span className="font-mono text-[10px] text-[#00d2ca]">{tool.output}</span>}
                  </div>
                  <span className="text-[11px] text-[#8b98a5]">Current tool</span>
                </DropdownMenuItem>
              ) : (
                <DropdownMenuItem key={tool.id} asChild>
                  <a data-testid={tool.testId} href={tool.href} className="flex flex-col items-start gap-0.5 cursor-pointer">
                    <div className="flex w-full items-center justify-between gap-2">
                      <span className="text-[12.5px] text-[#e3e9ee]">{tool.title}</span>
                      {tool.output && <span className="font-mono text-[10px] text-[#8b98a5]">{tool.output}</span>}
                    </div>
                    <span className="text-[11px] text-[#8b98a5]">{tool.description}</span>
                  </a>
                </DropdownMenuItem>
              )}
            </div>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
