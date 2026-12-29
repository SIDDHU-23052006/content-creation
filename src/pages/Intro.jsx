import { Link } from "react-router-dom";
import { useState } from "react";
import {
  ArrowRight, ArrowDown, PenLine, Sparkles, FileText, BarChart3,
  Mail, Megaphone, LayoutTemplate, CheckCircle2, MessageSquare, PlayCircle
} from "lucide-react";
import "./Intro.css";

const steps = [
  { label: "Choose & prompt", title: "Start with an idea", icon: Sparkles, description: "Pick your format, describe your topic and choose your audience and tone." },
  { label: "Review & refine", title: "Make it your own", icon: PenLine, description: "Review a draft, compare alternatives and refine your writing in the workspace." },
  { label: "Analyze & export", title: "Share with confidence", icon: BarChart3, description: "Explore estimated readability and keyword insights, then export or copy your work." },
];
const formats = [
  { title: "LinkedIn posts", description: "Professional updates, project stories and announcements.", icon: MessageSquare },
  { title: "Email drafts", description: "Clear, purposeful emails with the right tone.", icon: Mail },
  { title: "Blog intros", description: "Find a strong opening and a useful angle.", icon: FileText },
  { title: "Ad copy", description: "Explore messaging ideas for your audience.", icon: Megaphone },
  { title: "Tweets", description: "Keep short updates concise and focused.", icon: PenLine },
  { title: "General writing", description: "Start with a flexible prompt for your idea.", icon: LayoutTemplate },
];

function WorkflowPreview() {
  const [selected, setSelected] = useState(0);
  const step = steps[selected];
  return (
    <div className="ic-preview">
      <div className="ic-preview-header">
        <div className="ic-dots" aria-hidden="true"><span/><span/><span/></div>
        <span className="ic-preview-title">Info Creator workspace</span>
        <span className="ic-preview-tag">Illustrative preview</span>
      </div>
      <div className="ic-preview-tabs" role="group" aria-label="Preview workflow steps">
        {steps.map((item, index) => (
          <button key={item.label} type="button" aria-pressed={selected === index}
            onClick={() => setSelected(index)}
            className={selected === index ? "ic-step-active" : ""}>
            <item.icon size={17} aria-hidden="true" />
            <span>{item.label}</span>
          </button>
        ))}
      </div>
      <div className="ic-preview-body" aria-live="polite">
        <span className="ic-step-count">STEP 0{selected + 1} / 03</span>
        <h2>{step.title}</h2>
        <p>{step.description}</p>
        {selected === 0 && (
          <div className="ic-preview-surface">
            <span className="ic-field-label">Format</span>
            <div className="ic-mock-choice"><MessageSquare size={16} aria-hidden="true"/> LinkedIn post <span>⌄</span></div>
            <span className="ic-field-label">Topic</span>
            <div className="ic-mock-input">Introduce a student coding club and invite beginners to join.</div>
            <div className="ic-chips"><span>Friendly tone</span><span>Students</span><span>Short</span></div>
            <div className="ic-mock-action"><Sparkles size={16} aria-hidden="true"/> Generate draft <span>Preview</span></div>
          </div>
        )}
        {selected === 1 && (
          <div className="ic-preview-surface">
            <div className="ic-editor-tools" aria-hidden="true"><strong>B</strong><em>I</em><u>U</u><span>≡</span><span>↶</span><span>↷</span></div>
            <span className="ic-preview-tag">Example text, not a model result</span>
            <div className="ic-mock-document">
              <h3>Let's learn to code together.</h3>
              <p>Our student coding club is a welcoming space to practice, build small projects and learn from one another.</p>
              <p>Curious? Start with a simple idea and make it your own.</p>
            </div>
          </div>
        )}
        {selected === 2 && (
          <div className="ic-preview-surface">
            <div className="ic-mock-report"><BarChart3 size={22} aria-hidden="true"/><div><strong>Content insights</strong><span>Estimate-based writing feedback</span></div></div>
            {["Readability", "Keyword density", "Engagement & sentiment"].map((label, index) => <div className="ic-mock-metric" key={label}><span>{label}</span><div aria-hidden="true"><i style={{width: [78,57,66][index] + "%"}}/></div></div>)}
            <div className="ic-preview-tag">Schematic chart; no measured results</div>
          </div>
        )}
      </div>
      <div className="ic-preview-footer"><span>Explore the workflow without signing in</span><Link to="/demo">Try demo <ArrowRight size={15} aria-hidden="true"/></Link></div>
    </div>
  );
}

export default function Intro() {
  return (
    <div className="ic-landing">
      <a href="#landing-main" className="ic-skip">Skip to content</a>
      <header className="ic-header">
        <div className="ic-shell ic-header-inner">
          <Link to="/" className="ic-logo" aria-label="Info Creator home">
            <span className="ic-logo-mark"><Sparkles size={21} aria-hidden="true" /></span><span>Info<span className="ic-logo-accent">Creator</span></span>
          </Link>
          <nav aria-label="Main navigation" className="ic-nav">
            <a href="#explore">Explore</a><a href="#how-it-works">How it works</a>
          </nav>
          <div className="ic-header-actions">
            <Link to="/sign" className="ic-sign-in">Sign in</Link>
            <Link to="/sign?mode=signup" state={{ mode: "signup" }} className="ic-button ic-button-small">Create account <ArrowRight size={15} aria-hidden="true"/></Link>
          </div>
        </div>
      </header>
      <main id="landing-main">
        <section className="ic-hero">
          <div className="ic-shell ic-hero-grid">
            <div className="ic-hero-copy">
              <div className="ic-badge"><span/> <span>Your AI-assisted writing workspace</span></div>
              <h1>From first idea to <span>finished content.</span></h1>
              <p className="ic-hero-description">A focused place to draft, refine and organize LinkedIn posts, emails, ad copy, blog intros and more.</p>
              <div className="ic-actions">
                <Link to="/demo" className="ic-button ic-primary"><PlayCircle size={19} aria-hidden="true"/> Try Demo <ArrowRight size={18} aria-hidden="true"/></Link>
                <Link to="/sign?mode=signup" state={{ mode: "signup" }} className="ic-button ic-secondary">Create account</Link>
              </div>
              <p className="ic-note">No account needed to explore the demo. Live generation requires a configured provider.</p>
              <div className="ic-benefits"><span><CheckCircle2 size={16} aria-hidden="true"/>Multiple formats</span><span><CheckCircle2 size={16} aria-hidden="true"/>Rich-text editor</span><span><CheckCircle2 size={16} aria-hidden="true"/>Content insights</span></div>
            </div>
            <WorkflowPreview />
          </div>
        </section>
        <section className="ic-section" id="how-it-works">
          <div className="ic-shell">
            <div className="ic-section-heading"><span>WORKFLOW</span><h2>Three steps to better drafts.</h2><p>Take an idea from a prompt to a shareable piece of content, with space to make it your own.</p></div>
            <ol className="ic-steps">
              {steps.map((step, index) => <li className="ic-step-card" key={step.label}><span className="ic-number">0{index+1}</span><div className="ic-card-icon"><step.icon size={25} aria-hidden="true"/></div><h3>{step.title}</h3><p>{step.description}</p></li>)}
            </ol>
          </div>
        </section>
        <section className="ic-section ic-formats-section" id="explore">
          <div className="ic-shell">
            <div className="ic-section-heading"><span>CONTENT FORMATS</span><h2>A format for every idea.</h2><p>Use the right starting point for the message you want to write.</p></div>
            <div className="ic-format-grid">
              {formats.map(format => <article key={format.title} className="ic-format"><div className="ic-card-icon"><format.icon size={23} aria-hidden="true"/></div><div><h3>{format.title}</h3><p>{format.description}</p></div></article>)}
            </div>
          </div>
        </section>
        <section className="ic-shell ic-final-section">
          <div className="ic-final-card"><Sparkles size={32} aria-hidden="true"/><h2>Ready to make something?</h2><p>Try the interactive workspace, or create an account to begin.</p><div className="ic-actions"><Link className="ic-button ic-primary" to="/demo">Try Demo <ArrowRight size={18} aria-hidden="true"/></Link><Link className="ic-button ic-secondary" to="/sign">Sign in</Link></div></div>
        </section>
      </main>
      <footer className="ic-footer"><div className="ic-shell"><span>Info Creator · AI-assisted content workspace</span><a href="#landing-main">Back to top <ArrowDown size={15} aria-hidden="true" style={{transform: "rotate(180deg)"}}/></a></div></footer>
    </div>
  );
}
