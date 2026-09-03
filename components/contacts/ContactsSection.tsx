"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { UpdraftBehaviour } from "@/lib/glyph/behaviours/updraft";
import { GlyphSurface } from "@/lib/glyph/surface";
import { ContactLanyard } from "./ContactLanyard";
import { SocialLinks } from "./SocialLinks";

/**
 * Contacts.
 *
 * The closing section. The headline repeats the wordmark the intro assembles,
 * so the site ends on the words it began with, and the same character
 * material rises off it on hover.
 *
 * No scroll ownership here: this is an ordinary block in the page flow. After
 * three sections that each take over scrolling, the ending should simply be
 * a page you arrive at.
 */
export function ContactsSection() {
  const stageRef = useRef<HTMLDivElement>(null);
  const headlineRef = useRef<HTMLHeadingElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const surfaceRef = useRef<GlyphSurface | null>(null);
  const draftRef = useRef<UpdraftBehaviour | null>(null);

  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (reducedMotion) return;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    const headline = headlineRef.current;
    if (!canvas || !stage || !headline) return;

    const fg =
      getComputedStyle(document.documentElement).getPropertyValue("--fg").trim() ||
      "#f5f5f0";

    const surface = new GlyphSurface(canvas, { capacity: 1200, color: fg });
    const draft = new UpdraftBehaviour();

    draft.source = () =>
      Array.from(headline.querySelectorAll<HTMLElement>("[data-glyph-line]"));
    draft.origin = () => {
      const r = canvas.getBoundingClientRect();
      return { x: r.left, y: r.top };
    };

    surface.mount();
    surface.setBehaviour(draft);
    surfaceRef.current = surface;
    draftRef.current = draft;

    // The sampled ink is tied to layout, so it is thrown away when the
    // headline moves rather than being resampled every frame.
    const invalidate = () => draft.invalidate();
    const observer = new ResizeObserver(invalidate);
    observer.observe(headline);
    window.addEventListener("scroll", invalidate, { passive: true });

    return () => {
      window.removeEventListener("scroll", invalidate);
      observer.disconnect();
      surface.destroy();
      surfaceRef.current = null;
      draftRef.current = null;
    };
  }, [reducedMotion]);

  const enter = useCallback(() => {
    const s = surfaceRef.current;
    const d = draftRef.current;
    if (!s || !d) return;
    d.enter();
    s.run();
  }, []);

  const leave = useCallback(() => {
    draftRef.current?.leave();
    surfaceRef.current?.pointer(-9999, -9999, false);
  }, []);

  const move = useCallback((event: React.PointerEvent) => {
    const s = surfaceRef.current;
    const canvas = canvasRef.current;
    if (!s || !canvas) return;
    const r = canvas.getBoundingClientRect();
    s.pointer(event.clientX - r.left, event.clientY - r.top, true);
  }, []);

  const rupture = useCallback(() => {
    const s = surfaceRef.current;
    const d = draftRef.current;
    const headline = headlineRef.current;
    if (!s || !d || !headline) return;

    d.rupture(performance.now());
    s.run();

    /*
      Mirror the dissolve front onto the real type. The behaviour owns the
      progress; this just publishes it as a CSS variable driving the mask, so
      the DOM letterforms erase from the top at exactly the rate the glyphs
      are released. Written straight to style, never through React state.
    */
    let raf = 0;
    let idleFrames = 0;
    const follow = () => {
      headline.style.setProperty("--rupture", String(d.ruptureProgress));
      /*
        Keep following through the hold, where progress sits at 1, and the
        build, where it walks back to 0. Stopping the moment progress is
        falsy would freeze the mask mid-cycle and the type would never come
        back.
      */
      idleFrames = d.ruptureProgress <= 0 ? idleFrames + 1 : 0;
      if (idleFrames > 4) {
        headline.style.setProperty("--rupture", "0");
        return;
      }
      raf = requestAnimationFrame(follow);
    };
    raf = requestAnimationFrame(follow);
    void raf;
  }, []);

  return (
    <section className="contacts" id="contacts" aria-labelledby="contacts-heading">
      <div className="contacts__stage" ref={stageRef}>
        <canvas ref={canvasRef} className="contacts__glyphs" aria-hidden="true" />

        <div className="contacts__copy">
          <h2
            className="contacts__headline"
            id="contacts-heading"
            ref={headlineRef}
            onPointerEnter={(e) => {
              if (e.pointerType !== "touch") enter();
            }}
            onPointerMove={move}
            onPointerLeave={(e) => {
              if (e.pointerType !== "touch") leave();
            }}
            onPointerDown={rupture}
          >
            <span className="contacts__line" data-glyph-line>
              JO&rsquo;S
            </span>
            <span className="contacts__line" data-glyph-line>
              PORTFOLIO
            </span>
          </h2>

          <p className="contacts__lede">
            Still curious about me? Get to know me beyond the work.
          </p>

          <SocialLinks />
        </div>

        <div className="contacts__card">
          <ContactLanyard reducedMotion={reducedMotion} />
        </div>
      </div>

      <footer className="contacts__foot">
        <span>MALVIN JONATHAN</span>
        <span>SURABAYA, ID</span>
      </footer>
    </section>
  );
}
