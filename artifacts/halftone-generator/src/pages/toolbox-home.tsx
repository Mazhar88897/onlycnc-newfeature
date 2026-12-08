import { ArrowDownRight, ArrowUpRight, CircleDot, Grid2X2, MoveUpRight, ScanLine } from "lucide-react";
import onlyCncsLogo from "../assets/grid-generator-logo.webp";
import "./toolbox-home.css";

const mountainShape = "M14 108 47 63 61 81 94 18 128 81 143 56 174 108Z";
const toneSpot = (x: number, y: number, cx: number, cy: number, sx: number, sy: number) =>
  Math.exp(-0.5 * (((x - cx) / sx) ** 2 + ((y - cy) / sy) ** 2));
const mountainDots = Array.from({ length: 36 * 25 }, (_, index) => {
  const x = 12 + (index % 36) * 4.5;
  const y = 10 + Math.floor(index / 36) * 4;
  const slopeShade = Math.max(0, Math.min(0.34, (y - 36) / 210));
  const tone = Math.min(1,
    0.08 + slopeShade
    + 0.8 * toneSpot(x, y, 76, 60, 18, 22)
    + 0.75 * toneSpot(x, y, 135, 80, 13, 17)
    + 0.58 * toneSpot(x, y, 48, 82, 11, 16)
  );
  return {
    x,
    y,
    radius: 0.38 + tone * 1.3,
    opacity: 0.28 + tone * 0.68,
  };
});

const workflows = [
  {
    number: "01",
    name: "Feed and Speed Grid Generator",
    shortName: "Feed & Speed Grid",
    description: "Quickly create a feeds and speeds test grid to help dial-in your settings",
    href: "/grid-generator/",
    label: "TEST & CALIBRATE",
    output: "G-code",
    icon: Grid2X2,
    visual: "grid",
  },
  {
    number: "02",
    name: "Halftone Generator",
    shortName: "Halftone",
    description: "Turn an image into a machinable dot pattern with control over every pass.",
    href: "/halftone",
    label: "IMAGE TO TOOLPATH",
    output: "SVG",
    icon: CircleDot,
    visual: "halftone",
  },
  {
    number: "03",
    name: "Vector Pattern Tool",
    shortName: "Vector Pattern",
    description: "Build precise repeating vector patterns, ready to take to the machine.",
    href: "/vector-pattern/",
    label: "DESIGN & REPEAT",
    output: "SVG",
    icon: ScanLine,
    visual: "vector",
  },
  {
    number: "04",
    name: "Spoilboard Generator",
    shortName: "Spoilboard",
    description: "Lay out spoilboard strips, T-tracks and holes, then export true-scale SVGs for CAD/CAM.",
    href: "/spoilboard-generator/",
    label: "BUILD YOUR WORK SURFACE",
    output: "SVG",
    icon: Grid2X2,
    visual: "spoilboard",
  },
];

function PatternGraphic({ kind }: { kind: string }) {
  if (kind === "spoilboard") {
    return <div className="toolbox-art art-vector" aria-hidden="true"><svg viewBox="0 0 180 118" fill="none">{[0, 1, 2, 3].map(i => <g key={i}><rect x={18 + i * 37} y="12" width="32" height="94" stroke="currentColor" fill="currentColor" fillOpacity=".06" />{[0, 1, 2, 3].map(j => <circle key={j} cx={34 + i * 37} cy={26 + j * 22} r="3" stroke="currentColor" />)}</g>)}</svg></div>;
  }
  if (kind === "grid") {
    return <div className="toolbox-art art-grid" aria-hidden="true"><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /><span /></div>;
  }
  if (kind === "halftone") {
    return (
      <div className="toolbox-art art-dots" aria-hidden="true">
        <svg viewBox="0 0 180 118" fill="none">
          <defs>
            <clipPath id="halftoneMountainClip"><path d={mountainShape} /></clipPath>
          </defs>
          <g clipPath="url(#halftoneMountainClip)">
            {mountainDots.map((dot, i) => <circle key={i} cx={dot.x} cy={dot.y} r={dot.radius} fill="currentColor" opacity={dot.opacity} />)}
          </g>
          <path d={mountainShape} stroke="currentColor" strokeWidth=".75" opacity=".58" />
          <path d="M94 18 122 71 111 63 103 66 97 51 87 44Z" fill="#10151a" stroke="currentColor" strokeWidth=".5" opacity=".9" />
          <path d="m47 63 12 18-8-7-5-2-4-5Zm96-7 19 31-10-10-7-3-8-12Z" fill="#10151a" stroke="currentColor" strokeWidth=".45" opacity=".82" />
        </svg>
      </div>
    );
  }
  return (
    <div className="toolbox-art art-vector art-vector-pattern" aria-hidden="true">
      <svg viewBox="0 0 180 118" fill="none">
        {/* Subtle wide work-area guides to balance visual width with adjacent cards */}
        <g stroke="currentColor" opacity=".24">
          <line x1="12" y1="62" x2="168" y2="62" strokeWidth=".65" strokeDasharray="2.5 3" />
          <line x1="90" y1="14" x2="90" y2="112" strokeWidth=".65" strokeDasharray="2.5 3" />
          <path d="M16 24V16h8M156 16h8v8M16 100v8h8M156 108h8v-8" strokeWidth=".8" />
          <line x1="16" y1="42" x2="22" y2="42" strokeWidth=".7" />
          <line x1="16" y1="82" x2="22" y2="82" strokeWidth=".7" />
          <line x1="158" y1="42" x2="164" y2="42" strokeWidth=".7" />
          <line x1="158" y1="82" x2="164" y2="82" strokeWidth=".7" />
        </g>
        <text x="90" y="9" textAnchor="middle" fill="currentColor" fontFamily="monospace" fontSize="5.8" letterSpacing=".45" opacity=".88">Ø 30.00 mm</text>
        <g className="vector-rosette">
          <circle cx="90" cy="62" r="49" stroke="currentColor" strokeWidth=".85" strokeDasharray="3 2.5" opacity=".82" />
          <g stroke="currentColor" strokeWidth=".75" opacity=".76">
            {Array.from({ length: 18 }, (_, i) => (
              <ellipse key={i} cx="90" cy="62" rx="46" ry="8" transform={`rotate(${i * 10} 90 62)`} />
            ))}
          </g>
          <circle cx="90" cy="62" r="9.5" fill="#151c22" stroke="currentColor" strokeWidth="1.1" />
          <path d="M86.2 62h7.6M90 58.2v7.6" stroke="currentColor" strokeWidth=".85" />
          <rect x="136.5" y="59.5" width="5" height="5" fill="#151c22" stroke="currentColor" strokeWidth="1" />
        </g>
      </svg>
    </div>
  );
}

export default function ToolboxHome() {
  return (
    <main className="toolbox-home">
      <header className="toolbox-header">
        <a className="toolbox-brand" href="/" aria-label="Only CNCs toolbox home">
          <img src={onlyCncsLogo} alt="Only CNCs — Making CNC Easy" />
          <span className="brand-divider" />
          <span className="brand-caption">WORKSHOP<br />TOOLBOX</span>
        </a>
        <div className="header-status"><span className="status-light" /> BUILT FOR THE CUT</div>
      </header>

      <section className="toolbox-hero" aria-labelledby="toolbox-title">
        <div className="hero-copy">
          <div className="eyebrow"><span className="eyebrow-rule" /> CNC WORKFLOW SELECTOR <span className="eyebrow-index">/ 001—004</span></div>
          <h1 id="toolbox-title">The right tool<br />for <em>the next cut.</em></h1>
          <p className="hero-lede">From first test grid to finished pattern. Choose a workflow, dial in your settings, and make something real.</p>
          <nav className="hero-quick-links" aria-label="Quick launch tools" data-testid="nav-quick-tools">
            {workflows.map(({ number, shortName, href, output }) => (
              <a key={href} href={href} className="hero-quick-link">
                <span className="hero-quick-num">{number}</span>
                <span className="hero-quick-name">{shortName}</span>
                <span className="hero-quick-output">{output}</span>
                <ArrowUpRight size={13} strokeWidth={1.8} aria-hidden="true" />
              </a>
            ))}
          </nav>
          <a className="hero-jump" href="#workflows"><span>COMPARE ALL WORKFLOWS</span><ArrowDownRight size={16} strokeWidth={1.7} /></a>
        </div>
        <div className="hero-graphic" aria-hidden="true">
          <div className="hero-graphic-top"><span>OC / FIELD SYSTEMS</span><span>01—04</span></div>
          <div className="hero-machining">
            <div className="machine-ring ring-a" /><div className="machine-ring ring-b" /><div className="machine-ring ring-c" />
            <div className="machine-cross cross-x" /><div className="machine-cross cross-y" />
            <div className="machine-center"><span /></div>
            <div className="machine-coordinate coord-a">X 000.00</div>
            <div className="machine-coordinate coord-b">Y 000.00</div>
            <div className="machine-coordinate coord-c">Z 012.70</div>
            <div className="toolbit"><i /><b /></div>
          </div>
          <div className="hero-graphic-bottom"><span>WORK AREA / 300 × 300 MM</span><span className="live-mark"><i /> READY</span></div>
        </div>
        <div className="hero-index">01 <span>—</span> 04</div>
      </section>

      <section className="workflow-section" id="workflows" aria-labelledby="workflow-heading">
        <div className="section-heading">
          <div><span className="section-kicker">PICK YOUR PROCESS</span><h2 id="workflow-heading">Four ways to make it.</h2></div>
          <p>Start with what you're making.<br />We'll take it from there.</p>
        </div>
        <div className="workflow-list">
          {workflows.map(({ number, name, description, href, label, output, icon: Icon, visual }) => (
            <a className={`workflow-card workflow-${visual}`} href={href} key={name}>
              <div className="workflow-card-top">
                <span className="workflow-number">{number}<i /></span>
                <div className="workflow-badges">
                  <span className="workflow-output" data-testid={`badge-output-${visual}`}>{output === "G-code" ? "G-code (.nc)" : "SVG for CAM"}</span>
                  <span className="workflow-tag">{label}</span>
                </div>
              </div>
              <PatternGraphic kind={visual} />
              <div className="workflow-card-bottom">
                <div className="workflow-copy"><span className="workflow-icon"><Icon size={15} strokeWidth={1.7} /></span><h3>{name}</h3><p>{description}</p></div>
                <span className="workflow-launch" aria-hidden="true"><ArrowUpRight size={18} strokeWidth={1.6} /></span>
              </div>
              <span className="card-edge" aria-hidden="true" />
            </a>
          ))}
        </div>
      </section>

      <footer className="toolbox-footer">
        <div className="footer-note"><span className="footer-mark">OC</span><span>MADE FOR MAKERS.<br /><b>READY FOR THE MACHINE.</b></span></div>
        <div className="footer-coordinate">PRECISION IS A PRACTICE <span>·</span> ONLY CNCs</div>
        <a className="footer-up" href="#toolbox-title" aria-label="Back to top"><MoveUpRight size={15} /></a>
      </footer>
    </main>
  );
}
