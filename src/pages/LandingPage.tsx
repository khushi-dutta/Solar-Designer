import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import './LandingPage.css';

// ─── Giant Marquee Words (Reslink exactly: clamp(44px, 13vw, 68px), font-black) ───
const MARQUEE_WORDS = [
  'TIN SHED', 'GROUND MOUNT', 'AUTO STRING', 'LAYOUT DRAWINGS',
  'AI MODE', 'AUTO BOS', 'STRUCTURE', 'SHADOW SIMULATION',
  'TIN SHED', 'GROUND MOUNT', 'AUTO STRING', 'LAYOUT DRAWINGS',
  'AI MODE', 'AUTO BOS', 'STRUCTURE', 'SHADOW SIMULATION',
];

// ─── Why Installers Win (01 - 06) ───
const WHY_ITEMS = [
  { num: '01', title: 'No site visit required.', desc: 'Trace roof boundaries, parapets, and obstructions from satellite imagery in high resolution.' },
  { num: '02', title: 'Sales people drive it.', desc: 'Intuitive 3D canvas so your sales team can configure layouts directly in front of the client.' },
  { num: '03', title: 'Close on the roof.', desc: 'Generate bank-ready proposals and interactive 3D walkthroughs before leaving the customer property.' },
  { num: '04', title: 'Bypass all revisions.', desc: 'Engineering-grade stringing and electrical calculations ensure zero back-and-forth with the design desk.' },
  { num: '05', title: 'No gaps — site, design, sales.', desc: 'A unified workflow where the initial site sales pitch seamlessly becomes the final installation BOM.' },
  { num: '06', title: 'Beat competitors from your phone.', desc: 'Full mobile responsiveness lets you adjust panel counts and tariffs on the fly during client meetings.' },
];

// ─── Sticky Feature Stage Data (6 Steps with custom interactive visualizations) ───
const FEATURES = [
  {
    num: '01', total: '06',
    words: ['Any', 'roof', 'geometry.', 'Mapped', 'in', 'seconds.'],
    body: 'Automatic tracing of flat, gable, hip, multi-face, dormer and industrial profiles from satellite imagery. No manual CAD drawing. Parapets, curves, and pitch variations handled effortlessly.',
    tag: '100+ ROOF PROFILES',
    accent: '#7C83FD',
  },
  {
    num: '02', total: '06',
    words: ['Auto-layout.', 'Zero', 'manual', 'placement.'],
    body: 'Our panel placement engine fills every usable surface while respecting CEA setbacks, walkway fire codes, orientation and row-spacing from real shadow geometry — not rules of thumb.',
    tag: 'SUB-HOURLY IRRADIANCE',
    accent: '#F59E0B',
  },
  {
    num: '03', total: '06',
    words: ['Hour-by-hour', 'shadow', 'simulation.'],
    body: 'Each panel receives an individual solar-access score based on 365-day sun path physics. Shaded modules are automatically flagged and pruned before your proposal is exported.',
    tag: 'PER-PANEL SHADING',
    accent: '#10B981',
  },
  {
    num: '04', total: '06',
    words: ['IS/IEC-compliant', 'auto', 'stringing.'],
    body: 'String configuration, MPPT voltage window sizing, DC cable drop calculation, and protection sizing — all calculated to Indian standards (IS 732 / IEC 60364-7-712).',
    tag: 'CEA 2013 + IEC COMPLIANT',
    accent: '#EF4444',
  },
  {
    num: '05', total: '06',
    words: ['Bankable', 'energy', 'yield', '&', 'financials.'],
    body: 'Physics-based yield model accounting for NOCT thermal losses, bifacial albedo gain, and seasonal soiling. Ties into a 25-year cashflow with IRR, LCOE, and simple payback.',
    tag: 'DUFFIE & BECKMAN MODEL',
    accent: '#8B5CF6',
  },
  {
    num: '06', total: '06',
    words: ['One-click', 'proposal', '&', 'SLD', 'export.'],
    body: 'Single Line Diagrams (SLD), Bill of Materials (BOM), structural load reports, and customer presentation decks generated in under 90 seconds. Share via link or instant PDF.',
    tag: 'INSTANT SHARE & PRINT',
    accent: '#06B6D4',
  },
];

// ─── Testimonials from Indian Solar Leaders ───
const TESTIMONIALS = [
  {
    quote: "We used to spend two full days on CAD design. Now our sales engineers close deals on-site in 15 minutes.",
    name: "Rahul Verma",
    role: "Founder, SunPower EPC",
    image: "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200&h=230&fit=crop"
  },
  {
    quote: "No high-end laptops needed for our field sales team. It runs beautifully on standard tablets.",
    name: "Sneha Reddy",
    role: "Sales Lead, Deccan CleanTech",
    image: "https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200&h=230&fit=crop"
  },
  {
    quote: "Shadow simulation per panel stopped us from over-promising generation on complex roofs.",
    name: "Amit Shah",
    role: "Technical Director, SolarNova",
    image: "https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=200&h=230&fit=crop"
  },
  {
    quote: "The auto-stringing and compliance checking is a game changer. Submissions haven't bounced once.",
    name: "Priya Nair",
    role: "Design Head, GreenWatt Solar",
    image: "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=200&h=230&fit=crop"
  },
  {
    quote: "Managing multi-site commercial projects became seamless. We map roofs and present clean proposals.",
    name: "Rajesh Gupta",
    role: "Director Engineering, Delhi Solar Corp",
    image: "https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=200&h=230&fit=crop"
  },
  {
    quote: "DISCOM compliance rules are integrated directly, saving our team hours of manual checking.",
    name: "Kavita Sharma",
    role: "Compliance Head, Bharat Solar Builders",
    image: "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?w=200&h=230&fit=crop"
  },
  {
    quote: "The speed and accuracy of the shading physics engine are unmatched by any browser tool today.",
    name: "Deepak Sen",
    role: "Lead Designer, Urja Source",
    image: "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=200&h=230&fit=crop"
  },
  {
    quote: "Our clients love the detailed shade reports. It builds instant trust and speeds up sign-offs.",
    name: "Anjali Rao",
    role: "Partner, Renewable Horizons",
    image: "https://images.unsplash.com/photo-1544005313-94ddf0286df2?w=200&h=230&fit=crop"
  },
  {
    quote: "The automatic bill of materials (BOM) export coordinates directly with our procurement list.",
    name: "Manish Joshi",
    role: "Procurement Manager, Thar Solar Power",
    image: "https://images.unsplash.com/photo-1506794778202-cad84cf45f1d?w=200&h=230&fit=crop"
  },
  {
    quote: "XE Solar has completely streamlined our engineering-to-procurement workflow. Absolute lifesaver.",
    name: "Sanjay Dutta",
    role: "Chief Engineer, Apex Solar",
    image: "https://images.unsplash.com/photo-1560250097-0b93528c311a?w=200&h=230&fit=crop"
  },
  {
    quote: "The layout speed makes it possible to iterate with developers live during video calls.",
    name: "Pooja Hegde",
    role: "Lead Estimator, SunRays Tech",
    image: "https://images.unsplash.com/photo-1580489944761-15a19d654956?w=200&h=230&fit=crop"
  },
  {
    quote: "A premium cloud design system that has completely replaced our legacy desktop setup.",
    name: "Kunal Kapoor",
    role: "Senior Consultant, Solar Solutions Inc",
    image: "https://images.unsplash.com/photo-1500048993953-d23a436266cf?w=200&h=230&fit=crop"
  }
];

const FAQ_ITEMS = [
  {
    question: "What compliance standards do the 3D designs follow?",
    answer: "All 3D layouts, electrical cabling calculations, and wind load assessments comply fully with India's CEA 2013 regulations, IEC 60364-7-712 international codes, and IS 732 electrical standards."
  },
  {
    question: "How long does it take to generate a complete proposal?",
    answer: "Under 3 minutes. Simply input the address or coordinates, map the roof, place modules automatically, run the solar access analysis, and click export to generate a customer-ready PDF."
  },
  {
    question: "Do I need CAD software to use XE Solar?",
    answer: "No. XE Solar is a 100% browser-based application. You don't need to install any software, plugins, or high-end graphics cards. It runs instantly on any desktop, laptop, or tablet."
  },
  {
    question: "Can I export my design data for other software?",
    answer: "Yes. You can export complete single line diagrams (SLD) to PDF, bill of materials (BOM) to CSV/Excel, and CAD-compatible layouts for further editing."
  },
  {
    question: "Is there a free trial or limit on designs?",
    answer: "Yes, you can design your first 5 solar systems completely free with all features unlocked, including irradiance modeling and full PDF generation. No credit card is required to start."
  }
];

export default function LandingPage() {
  const navigate = useNavigate();
  const [scrolled, setScrolled] = useState(false);
  const [heroReady, setHeroReady] = useState(false);
  const [activeFeature, setActiveFeature] = useState(0);
  const [activeWhy, setActiveWhy] = useState(0);
  const [simHour, setSimHour] = useState(12); // For interactive solar simulation
  const [isPlayingSim, setIsPlayingSim] = useState(true);
  const [expandedFaq, setExpandedFaq] = useState<number | null>(null);
  const [activeTestimonial, setActiveTestimonial] = useState(0);

  const featureSectionRef = useRef<HTMLDivElement>(null);
  const whyListRef = useRef<HTMLOListElement>(null);
  const lineRef = useRef<HTMLDivElement>(null);

  // Navbar blur & Hero entrance
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 30);
    window.addEventListener('scroll', onScroll);
    const timer = setTimeout(() => setHeroReady(true), 100);
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearTimeout(timer);
    };
  }, []);

  // Sticky Feature Scroll Engine
  useEffect(() => {
    const handleScroll = () => {
      if (!featureSectionRef.current) return;
      const rect = featureSectionRef.current.getBoundingClientRect();
      const scrollableHeight = rect.height - window.innerHeight;
      if (scrollableHeight <= 0) return;
      const progress = Math.max(0, Math.min(1, -rect.top / scrollableHeight));
      const targetIndex = Math.min(FEATURES.length - 1, Math.floor(progress * FEATURES.length));
      setActiveFeature(targetIndex);

      // Animate expanding horizontal line in section headers
      if (lineRef.current) {
        const lineRect = lineRef.current.getBoundingClientRect();
        if (lineRect.top < window.innerHeight) {
          lineRef.current.style.transform = 'scaleX(1)';
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Sticky Why Scroll Engine
  useEffect(() => {
    const handleScroll = () => {
      if (!whyListRef.current) return;
      const rect = whyListRef.current.getBoundingClientRect();
      const viewHeight = window.innerHeight;
      const totalHeight = rect.height;
      if (totalHeight <= 0) return;
      const progress = Math.max(0, Math.min(1, (viewHeight * 0.5 - rect.top) / totalHeight));
      const targetIndex = Math.min(WHY_ITEMS.length - 1, Math.floor(progress * WHY_ITEMS.length));
      setActiveWhy(targetIndex);
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // Auto-play solar sun curve loop
  useEffect(() => {
    if (!isPlayingSim) return;
    const interval = setInterval(() => {
      setSimHour((prev) => (prev >= 18 ? 6 : prev + 0.5));
    }, 150);
    return () => clearInterval(interval);
  }, [isPlayingSim]);

  const currentFeat = FEATURES[activeFeature];

  // Calculate simulated yield based on hour (bell curve peaking at 12.5)
  const sunElevation = Math.max(0, Math.sin(((simHour - 6) / 12) * Math.PI));

  return (
    <div className="lp-root">
      
      {/* ── Navbar ── */}
      <nav className={`lp-nav ${scrolled ? 'lp-nav--scrolled' : ''}`}>
        <div className="lp-nav-inner">
          <a href="/" className="lp-logo" style={{ display: 'flex', alignItems: 'center' }}>
            <img src="/xesolar_logo.png" alt="XE Solar Logo" style={{ height: '36px', objectFit: 'contain' }} />
          </a>

          <div className="lp-nav-links">
            <a href="#workflow">Workflow</a>
            <a href="#simulation">Simulation</a>
            <a href="#handover">Proposals</a>
            <a href="#why">Why XE Solar</a>
          </div>

          <div className="lp-nav-actions">
            <button className="lp-btn-ghost" onClick={() => navigate('/studio')}>Log in</button>
            <button className="lp-btn-dark" onClick={() => navigate('/studio')}>
              <span>Start designing free</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M6 12L10 8L6 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
            </button>
          </div>
        </div>
      </nav>

      {/* ── Apple-Style Hero Section (Reslink Exact 100vh with 3D Perspective Device) ── */}
      <section className="lp-hero">
        
        {/* Hero Typography */}
        <div className={`lp-hero-text-wrap ${heroReady ? 'lp-hero-text-wrap--visible' : ''}`}>
          <p className="lp-eyebrow">THE NEXT-GEN SOLAR ENGINEERING PLATFORM</p>
          <h1 className="lp-hero-h1">The Future of Solar Engineering.</h1>
        </div>

        {/* Ambient Top Glow */}
        <div className="lp-hero-ambient-glow" aria-hidden="true" />

        {/* 3D Tilted Tablet Device Container (iPad Pro Tablet Mockup) */}
        <div className={`lp-hero-device-container ${heroReady ? 'lp-hero-device-container--visible' : ''}`}>
          <div className="lp-device-3d-tilt">
            <div className="lp-tablet-chassis">
              {/* Tablet Hardware Camera Sensor */}
              <div className="lp-tablet-camera" />

              {/* Tablet Inner Screen Glass */}
              <div className="lp-tablet-screen-wrap">
                {/* iPadOS App Header Bar */}
                <div className="lp-tablet-topbar">
                  <div className="lp-tablet-nav">
                    <span className="lp-tablet-icon">⚡</span>
                    <span className="lp-tablet-app-name">XE Solar Tablet OS</span>
                  </div>
                  <div className="lp-tablet-title">v2.4 — 3D Rooftop Engine & Shading Physics</div>
                  <div className="lp-tablet-status">● LIVE CEA COMPLIANT</div>
                </div>

                {/* Realistic Render / Screenshot View */}
                <div className="lp-tablet-screen">
                  <img src="/images/dashboard.png" alt="XE Solar 3D Canvas" className="lp-screen-bg-img" />
                  
                  {/* Live Floating Telemetry Overlay inside Screen */}
                  <div className="lp-screen-telemetry">
                    <div className="lp-telemetry-card">
                      <span className="lp-tel-label">PANEL ARRAY</span>
                      <span className="lp-tel-val">34 × 550W Bifacial</span>
                    </div>
                    <div className="lp-telemetry-card lp-telemetry-card--accent">
                      <span className="lp-tel-label">PLANT CAPACITY</span>
                      <span className="lp-tel-val">18.70 kWp</span>
                    </div>
                    <div className="lp-telemetry-card">
                      <span className="lp-tel-label">SPECIFIC YIELD</span>
                      <span className="lp-tel-val">1,540 kWh/kWp</span>
                    </div>
                    <div className="lp-telemetry-card">
                      <span className="lp-tel-label">IRR (25 YR)</span>
                      <span className="lp-tel-val" style={{ color: '#10B981' }}>24.8 %</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* iPad Home Indicator Bar */}
              <div className="lp-tablet-homebar" />
            </div>
          </div>
        </div>
      </section>

      {/* ── Giant Uppercase Marquee (Reslink Exactly) ── */}
      <div className="lp-marquee-section">
        <div className="lp-marquee-track">
          {MARQUEE_WORDS.map((word, idx) => (
            <span key={idx} className="lp-marquee-item">
              <span className="lp-marquee-word">{word}</span>
              <span className="lp-marquee-sep">•</span>
            </span>
          ))}
        </div>
      </div>

      {/* ── Why Installers Win Section (01 - 06 Numbered List with Live Preview) ── */}
      <section className="lp-why-section" id="why">
        <div className="lp-container">
          <div className="lp-why-grid">
            
            {/* Left Col: Numbered List */}
            <div className="lp-why-list-col">
              <div className="lp-section-eyebrow">WHY INSTALLERS WIN</div>
              <ol className="lp-why-list" ref={whyListRef}>
                {WHY_ITEMS.map((item, idx) => (
                  <li 
                    key={idx} 
                    className={`lp-why-row ${activeWhy === idx ? 'lp-why-row--active' : ''}`}
                    onMouseEnter={() => setActiveWhy(idx)}
                    onClick={() => setActiveWhy(idx)}
                  >
                    <span className="lp-why-num">{item.num}</span>
                    <div className="lp-why-content">
                      <h3 className="lp-why-title">{item.title}</h3>
                      <p className={`lp-why-desc ${activeWhy === idx ? 'lp-why-desc--open' : ''}`}>
                        {item.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              <button className="lp-btn-dark lp-btn-dark--lg" onClick={() => navigate('/studio')}>
                <span>Start designing free in browser</span>
                <svg width="18" height="18" viewBox="0 0 16 16" fill="none"><path d="M6 12L10 8L6 4" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>

            {/* Right Col: Photorealistic Apple iPhone 16 Pro Max Mockup */}
            <div className="lp-why-visual-col">
              <div className="lp-iphone-chassis">
                {/* Hardware Bezel & Glass */}
                <div className="lp-iphone-glass">
                  
                  {/* Top iOS Status Bar */}
                  <div className="lp-ios-statusbar">
                    <span className="lp-ios-time">9:41</span>
                    <div className="lp-ios-island">
                      <div className="lp-ios-cam" />
                    </div>
                    <div className="lp-ios-icons">
                      <span>5G</span>
                      <span className="lp-ios-battery">█</span>
                    </div>
                  </div>

                  {/* Mobile App Interface */}
                  <div className="lp-app-interface">
                    
                    {/* App Navbar */}
                    <div className="lp-app-nav">
                      <div className="lp-app-brand">
                        <span className="lp-app-logo">⚡</span>
                        <span>XE Solar Pro</span>
                      </div>
                      <span className="lp-app-pill">● LIVE 3D</span>
                    </div>

                    {/* App Interactive Viewport */}
                    <div className="lp-app-viewport">
                      <img src="/images/solar_3d.png" alt="3D Roof Array" className="lp-app-img" />
                      <div className="lp-app-hud">
                        <span className="lp-hud-chip">AZIMUTH 180°</span>
                        <span className="lp-hud-chip lp-hud-chip--green">IS 732 OK</span>
                      </div>
                    </div>

                    {/* iOS Sliding Bottom Sheet Card */}
                    <div className="lp-app-sheet" key={activeWhy}>
                      <div className="lp-sheet-handle" />
                      <div className="lp-sheet-meta">
                        <span className="lp-sheet-step">STEP 0{WHY_ITEMS[activeWhy].num} OF 06</span>
                        <span className="lp-sheet-sync">✓ Cloud Synced</span>
                      </div>
                      <h4 className="lp-sheet-title">{WHY_ITEMS[activeWhy].title}</h4>
                      <p className="lp-sheet-desc">{WHY_ITEMS[activeWhy].desc}</p>
                      
                      <button className="lp-sheet-action" onClick={() => navigate('/studio')}>
                        <span>Launch Mobile View</span>
                        <span>→</span>
                      </button>
                    </div>

                  </div>

                  {/* iOS Home Indicator Bar */}
                  <div className="lp-ios-homebar" />
                </div>
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* ── Sticky Feature Stage Section ("The workflow, end to end") ── */}
      <section className="lp-features-scroll-section" ref={featureSectionRef} id="workflow">
        <div className="lp-container">
          <div className="lp-features-header">
            <div className="lp-section-eyebrow">ADVANCED ROOFTOP ENGINEERING</div>
            <h2 className="lp-section-h2">From satellite trace to<br />bankable BOM in minutes.</h2>
            <div className="lp-horizontal-line" ref={lineRef} />
          </div>
        </div>

        {/* Sticky 100vh Container */}
        <div className="lp-sticky-viewport">
          <div className="lp-sticky-inner">
            <div className="lp-dark-stage">
              
              {/* Left Side: Step Details with Word-by-Word Animation */}
              <div className="lp-stage-left">
                <div className="lp-stage-step-counter">
                  <span className="lp-stage-indicator-dot" style={{ background: currentFeat.accent }} />
                  <span className="lp-stage-step-num">{currentFeat.num} / {currentFeat.total}</span>
                </div>

                <h3 className="lp-stage-title" key={`title-${activeFeature}`}>
                  {currentFeat.words.map((w, idx) => (
                    <span 
                      key={idx} 
                      className="lp-word-anim" 
                      style={{ animationDelay: `${idx * 35 + 100}ms` }}
                    >
                      {w}{' '}
                    </span>
                  ))}
                </h3>

                <p className="lp-stage-body" key={`body-${activeFeature}`}>
                  {currentFeat.body}
                </p>

                <div className="lp-stage-footer">
                  <div className="lp-stage-divider" />
                  <div className="lp-stage-tag-row">
                    <span className="lp-stage-tag" style={{ color: currentFeat.accent }}>
                      {currentFeat.tag}
                    </span>
                    <button className="lp-stage-try-btn" onClick={() => navigate('/studio')}>
                      <span>Try feature</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Side: Animated Interactive Visual Preview per Step */}
              <div className="lp-stage-right">

                <div className="lp-feature-visual-box" key={`visual-${activeFeature}`}>
                  
                  {/* Step 01: Roof Tracing Wireframe */}
                  {activeFeature === 0 && (
                    <div className="lp-vis-step01">
                      <div className="lp-vis-sat-bg" />
                      <div className="lp-vis-polygon" style={{ borderColor: currentFeat.accent }}>
                        <div className="lp-vis-vertex" style={{ top: '0%', left: '0%', background: currentFeat.accent }} />
                        <div className="lp-vis-vertex" style={{ top: '0%', right: '0%', background: currentFeat.accent }} />
                        <div className="lp-vis-vertex" style={{ bottom: '0%', right: '0%', background: currentFeat.accent }} />
                        <div className="lp-vis-vertex" style={{ bottom: '0%', left: '0%', background: currentFeat.accent }} />
                        <div className="lp-vis-label" style={{ color: currentFeat.accent }}>AZIMUTH: 180° SOUTH · PITCH: 12°</div>
                      </div>
                    </div>
                  )}

                  {/* Step 02: Animated Auto Layout Grid */}
                  {activeFeature === 1 && (
                    <div className="lp-vis-step02">
                      <div className="lp-vis-grid-container">
                        {Array.from({ length: 36 }).map((_, idx) => (
                          <div
                            key={idx}
                            className="lp-vis-module"
                            style={{
                              background: idx % 9 === 4 ? '#1e293b' : currentFeat.accent,
                              opacity: idx % 9 === 4 ? 0.3 : 0.9,
                              animationDelay: `${idx * 25}ms`,
                            }}
                          >
                            <span className="lp-mod-line" />
                          </div>
                        ))}
                      </div>
                      <div className="lp-vis-badge-float" style={{ borderColor: currentFeat.accent, color: '#fff' }}>
                        ⚡ 36 MODULES AUTO-PLACED IN 0.4s
                      </div>
                    </div>
                  )}

                  {/* Step 03: Shadow Access Physics */}
                  {activeFeature === 2 && (
                    <div className="lp-vis-step03">
                      <div className="lp-vis-sun-path">
                        <div className="lp-vis-sun-ball" />
                      </div>
                      <div className="lp-vis-shadow-house">
                        <div className="lp-vis-roof-surface">
                          <div className="lp-vis-shadow-cast" />
                          <div className="lp-vis-panel-row">
                            <span className="lp-p-chip" style={{ background: '#10B981' }}>99%</span>
                            <span className="lp-p-chip" style={{ background: '#10B981' }}>98%</span>
                            <span className="lp-p-chip" style={{ background: '#F59E0B' }}>84%</span>
                            <span className="lp-p-chip lp-p-chip--bad" style={{ background: '#EF4444' }}>42%</span>
                          </div>
                        </div>
                      </div>
                      <div className="lp-vis-badge-float" style={{ borderColor: '#10B981', color: '#10B981' }}>
                        ✓ SHADED MODULES PRUNED AUTOMATICALLY
                      </div>
                    </div>
                  )}

                  {/* Step 04: IS/IEC Stringing & Electricals */}
                  {activeFeature === 3 && (
                    <div className="lp-vis-step04">
                      <div className="lp-vis-string-flow">
                        <div className="lp-string-box" style={{ borderColor: currentFeat.accent }}>
                          <span>STRING 1 (17 MODULES)</span>
                          <strong>773.5 V · 13.1 A</strong>
                        </div>
                        <div className="lp-string-wire">
                          <span className="lp-wire-pulse" style={{ background: currentFeat.accent }} />
                        </div>
                        <div className="lp-inverter-box">
                          <div className="lp-inv-icon">⚡</div>
                          <div>
                            <div>SOLIS 15 kW INVERTER</div>
                            <small style={{ color: '#10B981' }}>MPPT 1 · OK (400V - 800V)</small>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Step 05: Financial Yield ROI Chart */}
                  {activeFeature === 4 && (
                    <div className="lp-vis-step05">
                      <div className="lp-chart-wrap">
                        <div className="lp-chart-bars">
                          {['Yr 1', 'Yr 5', 'Yr 10', 'Yr 15', 'Yr 20', 'Yr 25'].map((yr, idx) => (
                            <div key={idx} className="lp-bar-col">
                              <div 
                                className="lp-bar-fill" 
                                style={{ 
                                  height: `${35 + idx * 13}%`, 
                                  background: `linear-gradient(to top, ${currentFeat.accent}, #fff)` 
                                }} 
                              />
                              <span className="lp-bar-lbl">{yr}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="lp-vis-badge-float" style={{ borderColor: currentFeat.accent, color: '#fff' }}>
                        💰 NET 25-YR SAVINGS: ₹ 48.5 LAKHS
                      </div>
                    </div>
                  )}

                  {/* Step 06: Bankable Proposal Deck Export */}
                  {activeFeature === 5 && (
                    <div className="lp-vis-step06">
                      <div className="lp-pdf-deck">
                        <div className="lp-pdf-card lp-pdf-card--1">
                          <div className="lp-pdf-head">SINGLE LINE DIAGRAM (SLD)</div>
                          <div className="lp-pdf-lines" />
                        </div>
                        <div className="lp-pdf-card lp-pdf-card--2" style={{ borderColor: currentFeat.accent }}>
                          <div className="lp-pdf-head" style={{ color: currentFeat.accent }}>XE SOLAR PROPOSAL</div>
                          <div className="lp-pdf-hero-box" />
                          <div className="lp-pdf-row"><span>SYSTEM SIZE</span><strong>18.70 kWp</strong></div>
                          <div className="lp-pdf-row"><span>ANNUAL YIELD</span><strong>28,800 kWh</strong></div>
                          <div className="lp-pdf-row"><span>PAYBACK</span><strong>3.6 Years</strong></div>
                        </div>
                      </div>
                    </div>
                  )}

                </div>
              </div>

            </div>

            {/* Pagination Progress Dots below Stage */}
            <div className="lp-stage-pagination">
              {FEATURES.map((_, idx) => (
                <button
                  key={idx}
                  className={`lp-page-dot ${idx === activeFeature ? 'lp-page-dot--active' : ''}`}
                  style={{ background: idx === activeFeature ? currentFeat.accent : undefined }}
                  onClick={() => setActiveFeature(idx)}
                />
              ))}
            </div>
          </div>
        </div>

        {/* Mobile/Tablet Fallback List: Displays as static beautiful cards when sticky viewport is hidden */}
        <div className="lp-mobile-features-list">
          <div className="lp-container">
            <div className="lp-mobile-features-grid">
              {FEATURES.map((feat, idx) => (
                <div key={idx} className="lp-mobile-feat-card" style={{ borderTop: `4px solid ${feat.accent}` }}>
                  <div className="lp-mobile-feat-header">
                    <span className="lp-mobile-feat-num" style={{ color: feat.accent }}>STEP {feat.num} / {feat.total}</span>
                    <span className="lp-mobile-feat-tag" style={{ background: `${feat.accent}15`, color: feat.accent }}>
                      {feat.tag}
                    </span>
                  </div>
                  
                  <h3 className="lp-mobile-feat-title">
                    {feat.words.join(' ')}
                  </h3>
                  
                  <p className="lp-mobile-feat-body">{feat.body}</p>
                  
                  {/* Step Specific Visual Fallback */}
                  <div className="lp-mobile-feat-visual">
                    {idx === 0 && (
                      <div className="lp-vis-step01" style={{ height: '180px', position: 'relative' }}>
                        <div className="lp-vis-sat-bg" style={{ borderRadius: '12px' }} />
                        <div className="lp-vis-polygon" style={{ borderColor: feat.accent, width: '80%', height: '70%' }}>
                          <div className="lp-vis-vertex" style={{ top: '0%', left: '0%', background: feat.accent }} />
                          <div className="lp-vis-vertex" style={{ top: '0%', right: '0%', background: feat.accent }} />
                          <div className="lp-vis-vertex" style={{ bottom: '0%', right: '0%', background: feat.accent }} />
                          <div className="lp-vis-vertex" style={{ bottom: '0%', left: '0%', background: feat.accent }} />
                          <div className="lp-vis-label" style={{ color: feat.accent, fontSize: '9px', textShadow: '0 2px 4px rgba(0,0,0,0.8)' }}>SOUTH 180° · PITCH 12°</div>
                        </div>
                      </div>
                    )}
                    {idx === 1 && (
                      <div className="lp-vis-step02" style={{ height: '180px', padding: '10px' }}>
                        <div className="lp-vis-grid-container" style={{ gridTemplateColumns: 'repeat(6, 1fr)', gap: '6px', width: '90%' }}>
                          {Array.from({ length: 24 }).map((_, mIdx) => (
                            <div
                              key={mIdx}
                              className="lp-vis-module"
                              style={{
                                background: mIdx % 6 === 3 ? '#1e293b' : feat.accent,
                                opacity: mIdx % 6 === 3 ? 0.3 : 0.9,
                                height: '22px'
                              }}
                            >
                              <span className="lp-mod-line" />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    {idx === 2 && (
                      <div className="lp-vis-step03" style={{ height: '180px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center' }}>
                        <div className="lp-vis-shadow-house" style={{ transform: 'scale(0.8)', margin: 0 }}>
                          <div className="lp-vis-roof-surface">
                            <div className="lp-vis-panel-row" style={{ gap: '4px' }}>
                              <span className="lp-p-chip" style={{ background: '#10B981', fontSize: '9px', padding: '2px 4px' }}>99%</span>
                              <span className="lp-p-chip" style={{ background: '#10B981', fontSize: '9px', padding: '2px 4px' }}>98%</span>
                              <span className="lp-p-chip" style={{ background: '#F59E0B', fontSize: '9px', padding: '2px 4px' }}>84%</span>
                              <span className="lp-p-chip lp-p-chip--bad" style={{ background: '#EF4444', fontSize: '9px', padding: '2px 4px' }}>42%</span>
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                    {idx === 3 && (
                      <div className="lp-vis-step04" style={{ height: '180px', padding: '10px' }}>
                        <div className="lp-vis-string-flow" style={{ transform: 'scale(0.8)' }}>
                          <div className="lp-string-box" style={{ borderColor: feat.accent, padding: '12px', width: '180px' }}>
                            <span style={{ fontSize: '9px' }}>STRING 1</span>
                            <strong style={{ fontSize: '13px' }}>773.5V · 13.1A</strong>
                          </div>
                        </div>
                      </div>
                    )}
                    {idx === 4 && (
                      <div className="lp-vis-step05" style={{ height: '180px', padding: '10px' }}>
                        <div className="lp-chart-wrap" style={{ height: '120px', width: '90%' }}>
                          <div className="lp-chart-bars" style={{ gap: '12px' }}>
                            {['Yr 1', 'Yr 10', 'Yr 25'].map((yr, bIdx) => (
                              <div key={bIdx} className="lp-bar-col">
                                <div 
                                  className="lp-bar-fill" 
                                  style={{ 
                                    height: `${35 + bIdx * 25}%`, 
                                    background: `linear-gradient(to top, ${feat.accent}, #fff)` 
                                  }} 
                                />
                                <span className="lp-bar-lbl" style={{ fontSize: '9px' }}>{yr}</span>
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                    {idx === 5 && (
                      <div className="lp-vis-step06" style={{ height: '180px', display: 'flex', justifyContent: 'center', alignItems: 'center' }}>
                        <div className="lp-pdf-deck" style={{ transform: 'scale(0.75)' }}>
                          <div className="lp-pdf-card lp-pdf-card--2" style={{ borderColor: feat.accent, position: 'static', transform: 'none', boxShadow: 'none' }}>
                            <div className="lp-pdf-head" style={{ color: feat.accent, fontSize: '9px' }}>XE SOLAR PROPOSAL</div>
                            <div className="lp-pdf-hero-box" style={{ height: '35px' }} />
                            <div className="lp-pdf-row" style={{ fontSize: '9px', padding: '4px 0' }}><span>SYSTEM SIZE</span><strong>18.70 kWp</strong></div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  <button className="lp-mobile-feat-btn" onClick={() => navigate('/studio')} style={{ border: `1px solid ${feat.accent}`, color: feat.accent }}>
                    <span>Try {feat.tag.toLowerCase()}</span>
                    <span>→</span>
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* ── Section 6: The Simulation ("The sun moves. The shadows follow.") ── */}
      <section className="lp-simulation-section" id="simulation">
        <div className="lp-container">
          <div className="lp-sim-header">
            <div className="lp-section-eyebrow">365-DAY SHADING PHYSICS</div>
            <h2 className="lp-section-h2">Real-time irradiance.<br />Zero shadow guesswork.</h2>
            <p className="lp-sim-subtitle">
              Sub-hourly raytracing engine that computes exact solar access for every module across Indian weather patterns and roof obstructions.
            </p>
          </div>

          <div className="lp-sim-grid">
            
            {/* Left: Interactive Day-Curve Simulator Card */}
            <div className="lp-sim-card-main">
              <div className="lp-sim-card-top">
                <div className="lp-sim-live-badge">
                  <span className="lp-status-dot" style={{ background: '#FFB800' }} />
                  <span>SOLAR DAY-CURVE ENGINE · {Math.floor(simHour)}:{simHour % 1 === 0 ? '00' : '30'} HRS</span>
                </div>
                <button 
                  className="lp-sim-play-toggle" 
                  onClick={() => setIsPlayingSim(!isPlayingSim)}
                >
                  {isPlayingSim ? '⏸ Pause Simulation' : '▶ Play 12-Hr Loop'}
                </button>
              </div>

              {/* Simulated Sun Arc Canvas */}
              <div className="lp-sim-canvas">
                <div className="lp-sim-sun-arc">
                  <div 
                    className="lp-sim-sun-sphere" 
                    style={{ 
                      left: `${((simHour - 6) / 12) * 90 + 5}%`,
                      bottom: `${Math.sin(((simHour - 6) / 12) * Math.PI) * 75 + 10}%`,
                      boxShadow: `0 0 30px 10px rgba(255, 184, 0, ${sunElevation * 0.8})`
                    }} 
                  />
                </div>

                {/* 3D Roof Array experiencing light changes */}
                <div className="lp-sim-roof-array" style={{ filter: `brightness(${0.3 + sunElevation * 0.8})` }}>
                  {Array.from({ length: 24 }).map((_, idx) => (
                    <div 
                      key={idx} 
                      className={`lp-sim-mod ${idx === 5 || idx === 11 ? 'lp-sim-mod--shadow' : ''}`}
                      style={{
                        background: idx === 5 || idx === 11 
                          ? '#1e293b' 
                          : `linear-gradient(135deg, #1d4ed8, #3b82f6)`
                      }}
                    />
                  ))}
                </div>

                {/* Real-time slider */}
                <div className="lp-sim-slider-wrap">
                  <span className="lp-sim-time-lbl">06:00</span>
                  <input 
                    type="range" 
                    min="6" 
                    max="18" 
                    step="0.5" 
                    value={simHour} 
                    onChange={(e) => {
                      setIsPlayingSim(false);
                      setSimHour(parseFloat(e.target.value));
                    }}
                    className="lp-sim-range-input" 
                  />
                  <span className="lp-sim-time-lbl">18:00</span>
                </div>
              </div>
            </div>

            {/* Right: Stacked Metric Cards (Exact Reslink Colors & Layout) */}
            <div className="lp-sim-cards-right">
              
              {/* White Card: Annual Yield */}
              <div className="lp-metric-card lp-metric-card--white">
                <div className="lp-mc-label">ANNUAL YIELD GENERATION</div>
                <div className="lp-mc-num-row">
                  <span className="lp-mc-big-num">28,840</span>
                  <span className="lp-mc-unit">kWh/yr</span>
                </div>
                <p className="lp-mc-desc">Physics-based NOCT + bifacial albedo thermal modeling.</p>
              </div>

              {/* Slate Blue Card (Reslink Exact: bg-[rgb(122,130,153)]) */}
              <div className="lp-metric-card lp-metric-card--slate">
                <div className="lp-mc-label" style={{ color: 'rgba(255,255,255,0.7)' }}>SIMPLE PAYBACK PERIOD</div>
                <div className="lp-mc-num-row">
                  <span className="lp-mc-big-num" style={{ color: '#fff' }}>3.4</span>
                  <span className="lp-mc-unit" style={{ color: 'rgba(255,255,255,0.85)' }}>Years</span>
                </div>
                <p className="lp-mc-desc" style={{ color: 'rgba(255,255,255,0.8)' }}>Accounting for tariff escalation & 0.5% module degradation.</p>
              </div>

              {/* Dark Card: 25-Year Net Profit */}
              <div className="lp-metric-card lp-metric-card--dark">
                <div className="lp-mc-label" style={{ color: 'rgba(255,255,255,0.5)' }}>25-YEAR NET PROFIT</div>
                <div className="lp-mc-num-row">
                  <span className="lp-mc-big-num" style={{ color: '#10B981' }}>₹ 52.4</span>
                  <span className="lp-mc-unit" style={{ color: '#fff' }}>Lakhs</span>
                </div>
                <p className="lp-mc-desc" style={{ color: 'rgba(255,255,255,0.5)' }}>Total customer wealth generated over system lifetime.</p>
              </div>

            </div>

          </div>
        </div>
      </section>

      {/* ── Section 7: The Handover ("Every design becomes a ready-to-sign proposal.") ── */}
      <section className="lp-handover-section" id="handover">
        <div className="lp-container">
          <div className="lp-handover-header">
            <div className="lp-section-eyebrow">INSTANT PROPOSALS & SLDs</div>
            <h2 className="lp-section-h2">Close deals on the roof<br />with banker-ready decks.</h2>
            <p className="lp-handover-sub">
              IS/IEC bankable layouts, Single Line Diagrams, and interactive customer financial presentations — generated automatically. Zero redrawing in CAD required.
            </p>
          </div>

          {/* Fanned out deck of PDF sheets */}
          <div className="lp-deck-container">
            <div className="lp-deck-cards">
              
              <div className="lp-deck-card lp-deck-card--left">
                <div className="lp-deck-tag">ENGINEER'S SET</div>
                <div className="lp-deck-title">Single Line Diagram (SLD)</div>
                <div className="lp-deck-preview lp-dp-1">
                  <div className="lp-dp-line" />
                  <div className="lp-dp-line lp-dp-line--short" />
                  <div className="lp-dp-box-grid">
                    <span /> <span /> <span />
                  </div>
                </div>
                <div className="lp-deck-foot">✓ CEA 2013 Compliant · PDF 2 pp</div>
              </div>

              <div className="lp-deck-card lp-deck-card--center">
                <div className="lp-deck-tag" style={{ color: '#7C83FD' }}>CUSTOMER PROPOSAL</div>
                <div className="lp-deck-title">Financial & 3D Walkthrough</div>
                <div className="lp-deck-preview lp-dp-2">
                  <div className="lp-dp-hero-banner" />
                  <div className="lp-dp-stats">
                    <div><span>SAVINGS</span><strong>₹ 52.4 L</strong></div>
                    <div><span>PAYBACK</span><strong>3.4 Yrs</strong></div>
                  </div>
                </div>
                <div className="lp-deck-foot" style={{ color: '#7C83FD' }}>★ Most Popular · WhatsApp Ready</div>
              </div>

              <div className="lp-deck-card lp-deck-card--right">
                <div className="lp-deck-tag">PROCUREMENT</div>
                <div className="lp-deck-title">Bill of Materials (BOM)</div>
                <div className="lp-deck-preview lp-dp-3">
                  <div className="lp-dp-table-row"><span>Modules (550W)</span><strong>34 pcs</strong></div>
                  <div className="lp-dp-table-row"><span>Inverter (15kW)</span><strong>1 unit</strong></div>
                  <div className="lp-dp-table-row"><span>DC Cable (4 sqmm)</span><strong>120 m</strong></div>
                  <div className="lp-dp-table-row"><span>AC Cable (16 sqmm)</span><strong>45 m</strong></div>
                </div>
                <div className="lp-deck-foot">✓ Direct CSV / Excel Export</div>
              </div>

            </div>
          </div>
        </div>
      </section>

      {/* ── Section 8: Testimonials ── */}
      <section className="lp-testi-section">
        <div className="lp-testi-bg-grid" />
        <div className="lp-container lp-testi-container">
          
          {/* Floating Portraits Grid */}
          <div className="lp-testi-portraits-grid">
            {/* Background grids placeholders */}
            <div className="lp-testi-placeholder-card lp-placeholder-0"></div>
            <div className="lp-testi-placeholder-card lp-placeholder-1"></div>
            <div className="lp-testi-placeholder-card lp-placeholder-2"></div>
            <div className="lp-testi-placeholder-card lp-placeholder-3"></div>
            <div className="lp-testi-placeholder-card lp-placeholder-4"></div>

            {TESTIMONIALS.map((t, idx) => {
              const isActive = activeTestimonial === idx;
              return (
                <div 
                  key={idx} 
                  className={`lp-testi-portrait-card lp-port-${idx} ${isActive ? 'lp-port--active' : ''}`}
                  onMouseEnter={() => setActiveTestimonial(idx)}
                  onClick={() => setActiveTestimonial(idx)}
                >
                  <img src={t.image} alt={t.name} className="lp-port-img" />
                </div>
              );
            })}
          </div>

          {/* Central Interactive Quote Panel */}
          <div className="lp-testi-center-panel">
            <span className="lp-testi-badge">Testimonials</span>
            <h2 className="lp-testi-heading">Trusted by leaders</h2>
            <h3 className="lp-testi-subheading">from various industries</h3>
            
            <p className="lp-testi-desc">
              Learn why professionals trust our solutions to complete their customer journeys.
            </p>


            <button className="lp-testi-cta-btn" onClick={() => navigate('/studio')}>
              <span>Read Success Stories</span>
              <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
                <path d="M9 12L13 8L9 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
                <path d="M3 8H13" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
              </svg>
            </button>
          </div>

        </div>
      </section>
      {/* ── Section 8.5: Frequently Asked Questions ── */}
      <section className="lp-faq-section">
        <div className="lp-container lp-faq-container">
          <div className="lp-faq-left">
            <h2 className="lp-faq-title">Frequently<br />Asked<br />Questions</h2>
          </div>
          <div className="lp-faq-right">
            {FAQ_ITEMS.map((item, idx) => {
              const isExpanded = expandedFaq === idx;
              return (
                <div key={idx} className="lp-faq-item">
                  <button 
                    className="lp-faq-question-btn" 
                    onClick={() => setExpandedFaq(isExpanded ? null : idx)}
                    aria-expanded={isExpanded}
                  >
                    <span className="lp-faq-question-text">{item.question}</span>
                    <span className={`lp-faq-icon ${isExpanded ? 'lp-faq-icon--expanded' : ''}`}>+</span>
                  </button>
                  <div className={`lp-faq-answer-wrapper ${isExpanded ? 'lp-faq-answer-wrapper--expanded' : ''}`}>
                    <div className="lp-faq-answer-content">
                      <p className="lp-faq-answer">{item.answer}</p>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Section 9: Final Call to Action ── */}
      <section className="lp-cta-section">
        <div className="lp-cta-ambient" aria-hidden="true" />
        <div className="lp-container">
          <div className="lp-cta-inner">
            <div className="lp-section-eyebrow" style={{ color: '#888' }}>NO SETUP OR CREDIT CARD REQUIRED</div>
            <h2 className="lp-cta-h2">Design your first system.<br />Right now in browser.</h2>
            <p className="lp-cta-p">
              Open XE Solar, enter any property address or coordinates in India, and generate an IS/IEC bankable engineering layout + customer proposal in under 3 minutes.
            </p>

            <div className="lp-cta-btn-row">
              <button className="lp-btn-dark lp-btn-dark--xl" onClick={() => navigate('/studio')}>
                <span>Open XE Solar Free</span>
                <svg width="20" height="20" viewBox="0 0 16 16" fill="none"><path d="M6 12L10 8L6 4" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg>
              </button>
            </div>

            <div className="lp-cta-trust-badges">
              <span>✓ Instant browser access</span>
              <span>✓ CEA 2013 / IEC 60364 compliant</span>
              <span>✓ Free for first 5 designs</span>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ── */}
      <footer className="lp-footer">
        <div className="lp-container">
          <div className="lp-footer-top">
            <div className="lp-footer-brand">
              <div className="lp-logo" style={{ display: 'flex', alignItems: 'center', marginBottom: '16px' }}>
                <img src="/logo_blackbg.png" alt="XE Solar Logo" style={{ height: '36px', objectFit: 'contain' }} />
              </div>
              <p className="lp-footer-tagline">
                Arka-grade solar rooftop engineering & 3D visualization platform. Built specifically for Indian EPCs, installers, and sales engineers.
              </p>
            </div>

            <div className="lp-footer-links">
              <div className="lp-footer-col">
                <div className="lp-footer-col-title">PLATFORM</div>
                <a href="#workflow">3D Rooftop Modeling</a>
                <a href="#simulation">Shading Simulation</a>
                <a href="#workflow">Auto Stringing Engine</a>
                <a href="#handover">Proposal Generation</a>
              </div>
              <div className="lp-footer-col">
                <div className="lp-footer-col-title">COMPLIANCE</div>
                <a href="#">CEA 2013 Regulations</a>
                <a href="#">IEC 60364-7-712</a>
                <a href="#">IS 732 Standards</a>
                <a href="#">ALMM Module Library</a>
              </div>
              <div className="lp-footer-col">
                <div className="lp-footer-col-title">COMPANY</div>
                <a href="#">About Us</a>
                <a href="#">EPC Partnership</a>
                <a href="#">Contact Support</a>
                <a href="#">Privacy Policy</a>
              </div>
            </div>
          </div>

        </div>

        {/* ── Award-Winning Architectural Kinetic Footer End ── */}
        <div className="lp-footer-architectural-end">
          <div className="lp-container">
            <div className="lp-footer-end-bar">
              <div className="lp-end-brand-col">
                <span className="lp-end-icon">⚡</span>
                <span className="lp-end-title">XE Solar + 3D Rooftop Engine by Arka</span>
              </div>
              <div className="lp-end-copyright">
                ©2026 XE Solar Technologies, Inc. All rights reserved.
              </div>
            </div>
          </div>

          {/* Edge-to-Edge Architectural Waveform Lines (Top & Bottom Offset Tiers) */}
          <div className="lp-end-waveform-container" aria-hidden="true">
            <div className="lp-waveform-tier lp-waveform-tier--top" />
            <div className="lp-waveform-tier lp-waveform-tier--bottom" />
          </div>
        </div>
      </footer>

    </div>
  );
}
