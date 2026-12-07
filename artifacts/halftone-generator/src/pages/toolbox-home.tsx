import { ArrowDownRight, ArrowUpRight, CircleDot, Grid2X2, MoveUpRight, ScanLine } from "lucide-react";
import onlyCncsLogo from "../assets/grid-generator-logo.webp";
import "./toolbox-home.css";

const workflows = [
  {
    number: "01",
    name: "Feed and Speed Grid Generator",
    description: "Quickly create a feeds and speeds test grid to help dial-in your settings",
    href: "/grid-generator/",
    label: "TEST & CALIBRATE",
    icon: Grid2X2,
    visual: "grid",
  },
  {
    number: "02",
    name: "Halftone Generator",
    description: "Turn an image into a machinable dot pattern with control over every pass.",
    href: "/halftone",
    label: "IMAGE TO TOOLPATH",
    icon: CircleDot,
    visual: "halftone",
  },
  {
    number: "03",
    name: "Vector Pattern Tool",
    description: "Build precise repeating vector patterns, ready to take to the machine.",
    href: "/vector-pattern/",
    label: "DESIGN & REPEAT",
    icon: ScanLine,
    visual: "vector",
  },
  {
    number: "04",
    name: "Spoilboard Generator",
    description: "Lay out spoilboard strips, T-tracks and holes, then export true-scale SVGs for CAD/CAM.",
    href: "/spoilboard-generator/",
    label: "BUILD YOUR WORK SURFACE",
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
            <pattern id="halftoneDogDots" width="8" height="8" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1.5" fill="currentColor" />
              <circle cx="6" cy="2" r=".8" fill="currentColor" />
              <circle cx="2" cy="6" r="1" fill="currentColor" />
              <circle cx="6" cy="6" r="1.7" fill="currentColor" />
            </pattern>
            <mask id="halftoneDogMask">
              <rect width="180" height="118" fill="black" />
              <path d="M58 39C51 26 42 24 40 33C37 45 42 62 55 70C51 83 62 97 74 103C84 108 96 108 106 103C118 97 129 83 125 70C138 62 143 45 140 33C138 24 129 26 122 39C113 32 102 29 90 30C78 29 67 32 58 39Z" fill="white" />
            </mask>
          </defs>
          <g transform="translate(90 61) scale(1.14) translate(-90 -61)">
            <rect width="180" height="118" fill="url(#halftoneDogDots)" mask="url(#halftoneDogMask)" />
            <path d="M58 39C51 26 42 24 40 33C37 45 42 62 55 70C51 83 62 97 74 103C84 108 96 108 106 103C118 97 129 83 125 70C138 62 143 45 140 33C138 24 129 26 122 39C113 32 102 29 90 30C78 29 67 32 58 39Z" stroke="currentColor" strokeWidth=".8" opacity=".75" />
            <path d="M49 37Q50 53 59 61M131 37Q130 53 121 61" stroke="currentColor" strokeWidth="1" opacity=".55" />
            <ellipse cx="75" cy="61" rx="4.5" ry="5.5" fill="#10151a" stroke="currentColor" strokeWidth=".9" />
            <ellipse cx="105" cy="61" rx="4.5" ry="5.5" fill="#10151a" stroke="currentColor" strokeWidth=".9" />
            <circle cx="76" cy="61" r="1.6" fill="currentColor" />
            <circle cx="106" cy="61" r="1.6" fill="currentColor" />
            <ellipse cx="82" cy="79" rx="8" ry="5.5" fill="#10151a" stroke="currentColor" strokeWidth=".8" opacity=".9" />
            <ellipse cx="98" cy="79" rx="8" ry="5.5" fill="#10151a" stroke="currentColor" strokeWidth=".8" opacity=".9" />
            <path d="M84 70Q90 66 96 70Q95 77 90 77Q85 77 84 70Z" fill="currentColor" />
            <path d="M90 77V81M90 81Q84 87 79 83M90 81Q96 87 101 83" stroke="currentColor" strokeWidth=".9" strokeLinecap="round" />
            <path d="M87 87Q90 89 93 87V92Q90 95 87 92Z" fill="currentColor" opacity=".65" />
          </g>
        </svg>
      </div>
    );
  }
  return (
    <div className="toolbox-art art-vector" aria-hidden="true">
      <svg viewBox="0 0 180 118" fill="none">
        <text x="90" y="10" textAnchor="middle" fill="currentColor" fontFamily="monospace" fontSize="5.5" letterSpacing=".4">Ø 30.00 mm</text>
        <circle cx="90" cy="61" r="47" stroke="currentColor" strokeWidth=".8" strokeDasharray="3 2.5" opacity=".8" />
        <g stroke="currentColor" strokeWidth=".72" opacity=".72">
          {Array.from({ length: 18 }, (_, i) => (
            <ellipse key={i} cx="90" cy="61" rx="44" ry="7.5" transform={`rotate(${i * 10} 90 61)`} />
          ))}
        </g>
        <circle cx="90" cy="61" r="9" fill="#151c22" stroke="currentColor" strokeWidth="1.1" />
        <path d="M86.5 61h7M90 57.5v7" stroke="currentColor" strokeWidth=".8" />
        <rect x="134.5" y="58.5" width="5" height="5" fill="#151c22" stroke="currentColor" strokeWidth="1" />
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
          <a className="hero-jump" href="#workflows"><span>CHOOSE A WORKFLOW</span><ArrowDownRight size={16} strokeWidth={1.7} /></a>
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
          {workflows.map(({ number, name, description, href, label, icon: Icon, visual }) => (
            <a className={`workflow-card workflow-${visual}`} href={href} key={name}>
              <div className="workflow-card-top"><span className="workflow-number">{number}<i /></span><span className="workflow-tag">{label}</span></div>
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
