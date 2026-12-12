import type { CSSProperties } from 'react'
import { LANDING as S } from './content'
import {
  NavLinks,
  Capabilities,
  CapabilityHeading,
  ResearchIntro,
  Notes,
  AccessIntro,
  FooterGrid,
  FooterLegal,
} from './ReferenceSections'
import OpenContractForm from './OpenContractForm'
import AppearanceControl from '@/components/ui/AppearanceControl'
import ProductScreens from './ProductScreens'

export default function ReferenceDocument() {
  return (
    <>
      <a className="skip" href="#capabilities">
        Skip to content
      </a>

      <canvas id="bgCanvas" aria-hidden="true"></canvas>
      <canvas id="cpuCanvas" aria-hidden="true"></canvas>
      <div className="grain" id="grainEl" aria-hidden="true"></div>

      <nav id="nav" aria-label="Primary" data-reference-navigation="true">
        <a className="brand" href="#hero" aria-label="Home">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1"></rect>
            <g fill="currentColor">
              <rect x="1" y="1" width="3.5" height="3.5"></rect>
              <rect x="8" y="1" width="3.5" height="3.5"></rect>
              <rect x="4.5" y="4.5" width="3.5" height="3.5"></rect>
              <rect x="11.5" y="4.5" width="3.5" height="3.5"></rect>
              <rect x="1" y="8" width="3.5" height="3.5"></rect>
              <rect x="8" y="8" width="3.5" height="3.5"></rect>
              <rect x="4.5" y="11.5" width="3.5" height="3.5"></rect>
              <rect x="11.5" y="11.5" width="3.5" height="3.5"></rect>
            </g>
          </svg>
          <span id="brandName">{S.brand}</span>
        </a>
        <div className="nav-links" id="navLinks">
          <NavLinks />
        </div>
        <span id="navClock" aria-hidden="true">
          --:--:-- UTC
        </span>
        <a className="nav-cta" id="navCta" href="/dashboard">
          {S.navCta}
        </a>
        <button id="menuBtn" aria-label="Menu" aria-expanded="false">
          <span></span>
          <span></span>
        </button>
        <div id="navProgress" aria-hidden="true"></div>
        <AppearanceControl />
      </nav>

      <dialog id="menuOverlay" aria-label="Navigation">
        <button type="button" id="menuClose" aria-label="Close navigation">
          CLOSE ×
        </button>
        <div id="menuLinks">
          <NavLinks mobile />
        </div>
        <p className="menu-foot" id="menuFoot">
          {S.menuFoot}
        </p>
      </dialog>

      <div id="main">
        <section id="hero" aria-label="Introduction">
          <div className="hero-scrim" aria-hidden="true"></div>
          <span className="corner tl" aria-hidden="true">
            +
          </span>
          <span className="corner tr" aria-hidden="true">
            +
          </span>
          <span className="corner bl" aria-hidden="true">
            +
          </span>
          <span className="corner br" aria-hidden="true">
            +
          </span>
          <span className="hero-fig" id="heroFig" aria-hidden="true">
            {S.hero.fig}
          </span>
          <div className="wrap hero-inner">
            <p
              className="eyebrow"
              id="eyebrow"
              data-entrance={true}
              style={{ '--d': '.1s' } as CSSProperties}
            >
              {S.hero.eyebrow}
            </p>
            <h1 className="hero-title">
              <span className="line-mask">
                <span
                  className="line line-a"
                  id="heroLineA"
                  style={{ '--d': '.22s' } as CSSProperties}
                >
                  {S.hero.lineA}
                </span>
              </span>
              <span className="line-mask">
                <span
                  className="line line-b"
                  id="heroLineB"
                  style={{ '--d': '.36s' } as CSSProperties}
                >
                  {S.hero.lineB}
                </span>
              </span>
            </h1>
            <div className="hero-lower" id="heroLower">
              <p
                className="hero-sub"
                id="heroSub"
                data-entrance={true}
                style={{ '--d': '.55s' } as CSSProperties}
              >
                <span dangerouslySetInnerHTML={{ __html: S.hero.sub }} />
              </p>
              <div
                className="hero-cta"
                id="heroCta"
                data-entrance={true}
                style={{ '--d': '.68s' } as CSSProperties}
              >
                <>
                  <a className="btn btn-solid" href="/dashboard">
                    {S.hero.primary}
                  </a>
                  <a className="btn btn-ghost" href="#capabilities">
                    {S.hero.secondary}
                  </a>
                </>
              </div>
            </div>
            <div
              className="hero-status"
              data-entrance={true}
              style={{ '--d': '.82s' } as CSSProperties}
            >
              <span className="rule-draw" aria-hidden="true"></span>
              <span className="live">
                <i></i>LIVE FIELD
              </span>
              <span id="stMode">BAYER 8×8</span>
              <span className="sep">/</span>
              <span id="stRes">:×:</span>
              <span className="sep">/</span>
              <span id="stFps">BOOT</span>
              <span className="sep">/</span>
              <span>
                SEED <span id="stSeed">4127</span>
              </span>
              <span id="stPtr">X+0.00 Y+0.00</span>
              <span id="scrollCue">
                SCROLL <i>↓</i>
              </span>
            </div>
          </div>
        </section>

        <div className="ticker" aria-hidden="true">
          <div className="ticker-track" id="tickerTrack">
            <div className="ticker-group" id="tickerGroup">
              <>
                {S.ticker.map((text) => (
                  <span key={text}>
                    {text}
                    <i>▚</i>
                  </span>
                ))}
              </>
            </div>
          </div>
        </div>

        <section id="capabilities" className="sec-paper sec-pad" aria-label="Capabilities">
          <div className="wrap">
            <header className="sec-head" id="capHead" data-reveal={true}>
              <CapabilityHeading />
            </header>
            <div className="cap-list" id="capList">
              <Capabilities />
            </div>
          </div>
        </section>

        <ProductScreens />

        <section id="research" className="sec-pad" aria-label="Research highlights">
          <div className="wrap research-grid">
            <div className="research-left" id="resLeft" data-reveal={true}>
              <ResearchIntro />
            </div>
            <div className="research-list" id="resList">
              <Notes />
            </div>
          </div>
        </section>

        <section id="access" className="sec-cta sec-pad" aria-label="Request access">
          <div className="wrap cta-grid">
            <div className="cta-left" id="ctaLeft" data-reveal={true}>
              <AccessIntro />
            </div>
            <div className="cta-card" data-reveal={true} style={{ '--d': '.1s' } as CSSProperties}>
              <OpenContractForm />
            </div>
          </div>
        </section>
      </div>

      <footer id="footer" aria-label="Footer">
        <div className="wrap">
          <div className="footer-word" id="footerWord" aria-hidden="true">
            {S.brand}
          </div>
          <div className="footer-grid" id="footerGrid">
            <FooterGrid />
          </div>
          <div className="footer-legal" id="footerLegal">
            <FooterLegal />
          </div>
        </div>
      </footer>

      <div id="console" role="region" aria-label="Live field console">
        <div className="con-scroll" id="conScroll">
          <div className="con-brand">
            <span className="con-title">FIELD CONSOLE</span>
            <span id="presetName">PRESET: DEFAULT</span>
          </div>
          <label className="con-item">
            <span className="con-label">DITHER</span>
            <select id="modeSelect" aria-label="Dither algorithm">
              <option value="0">BAYER 2×2</option>
              <option value="1">BAYER 4×4</option>
              <option value="2">BAYER 8×8</option>
              <option value="3">DIFFUSION FS</option>
              <option value="4">RAW SIGNAL</option>
            </select>
          </label>
          <label className="con-item">
            <span className="con-label">
              PIXEL{' '}
              <b className="con-val" id="vPixel">
                3PX
              </b>
            </span>
            <input
              type="range"
              id="rPixel"
              min="1"
              max="8"
              step="1"
              defaultValue="3"
              aria-label="Dither pixel size"
            />
          </label>
          <label className="con-item">
            <span className="con-label">
              FLOW{' '}
              <b className="con-val" id="vFlow">
                60%
              </b>
            </span>
            <input
              type="range"
              id="rFlow"
              min="0"
              max="2"
              step="0.05"
              defaultValue="0.6"
              aria-label="Field flow speed"
            />
          </label>
          <label className="con-item">
            <span className="con-label">
              WARP{' '}
              <b className="con-val" id="vWarp">
                90%
              </b>
            </span>
            <input
              type="range"
              id="rWarp"
              min="0"
              max="2"
              step="0.05"
              defaultValue="0.9"
              aria-label="Domain warp"
            />
          </label>
          <label className="con-item">
            <span className="con-label">
              DEPTH{' '}
              <b className="con-val" id="vDepth">
                65%
              </b>
            </span>
            <input
              type="range"
              id="rDepth"
              min="0"
              max="1"
              step="0.02"
              defaultValue="0.65"
              aria-label="Fog density"
            />
          </label>
          <label className="con-item">
            <span className="con-label">
              GAIN{' '}
              <b className="con-val" id="vGain">
                1.10×
              </b>
            </span>
            <input
              type="range"
              id="rGain"
              min="0.5"
              max="2"
              step="0.05"
              defaultValue="1.1"
              aria-label="Contrast gain"
            />
          </label>
          <label className="con-item">
            <span className="con-label">
              BIAS{' '}
              <b className="con-val" id="vBias">
                +0.00
              </b>
            </span>
            <input
              type="range"
              id="rBias"
              min="-0.25"
              max="0.25"
              step="0.01"
              defaultValue="0"
              aria-label="Threshold bias"
            />
          </label>
          <button className="con-btn" id="seedBtn">
            SEED <b id="seedVal">4127</b> ⟳
          </button>
          <div className="con-item con-toggles">
            <button className="con-toggle" id="tInvert" aria-pressed="false">
              <i></i>INVERT
            </button>
            <button className="con-toggle" id="tGrain" aria-pressed="true">
              <i></i>GRAIN
            </button>
          </div>
          <div className="con-item con-actions">
            <button className="con-btn" id="btnRandom">
              ⚄ RANDOM
            </button>
            <button className="con-btn" id="btnReset">
              ↺ RESET
            </button>
            <button className="con-btn" id="btnExport">
              ↓ PNG
            </button>
          </div>
        </div>
      </div>

      <div id="toasts" role="status" aria-live="polite"></div>
    </>
  )
}
