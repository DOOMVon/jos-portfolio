"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useGlyph } from "@/components/glyph/GlyphContext";
import { HoldTip, type HoldTipHandle } from "@/components/hero/HoldTip";
import { WorkLinks } from "@/components/works/WorkLinks";
import { AVAILABILITY, ENDING, ID_CARD, SOCIALS } from "@/lib/contacts/content";
import type { Stage } from "@/lib/finale/stage";
import { HOLD } from "@/lib/glyph/config";
import { inSight, useReducedMotion } from "@/lib/media";
import { readSteps } from "@/lib/sketch/steps";
import { useTally } from "@/lib/visit";
import cardDark from "@/public/badge/card-dark.webp";
import cardLight from "@/public/badge/card-light.webp";
import hookDark from "@/public/badge/hook-dark.webp";
import hookLight from "@/public/badge/hook-light.webp";
import weaveDark from "@/public/badge/weave-dark.webp";
import weaveLight from "@/public/badge/weave-light.webp";
import { Badge } from "./Badge";
import { Barcode } from "./Barcode";
import { EmailButtons } from "./EmailButtons";
import { SoundSwitch } from "./SoundSwitch";
import { VisitorPass } from "./VisitorPass";

/** A finger that moves further than this is scrolling. */
const SLOP = 9;
const STRAPS = [
  { cloth: weaveLight.src, print: weaveDark.src, text: ID_CARD.strap },
  { cloth: weaveDark.src, print: weaveLight.src, text: "VISITOR" },
];

const today = () =>
  new Date()
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .toUpperCase();

function Sentence({ rows, side }: { rows: readonly string[]; side: "hear" | "seek" }) {
  return (
    <p className={`finale__line finale__line--${side}`} data-line aria-hidden="true">
      {rows.map((row) => (
        <span key={row}>
          {Array.from(row, (char, i) => (char === " " ? " " : <i key={i}>{char}</i>))}
        </span>
      ))}
    </p>
  );
}

export function ContactsSection() {
  const { header, finale } = useGlyph();
  const still = useReducedMotion();
  const tally = useTally();

  const sectionRef = useRef<HTMLElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const shakerRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const wordsRef = useRef<HTMLHeadingElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const cordsRef = useRef<HTMLCanvasElement>(null);
  const idRef = useRef<HTMLDivElement>(null);
  const passRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLCanvasElement>(null);
  const tipRef = useRef<HoldTipHandle>(null);

  const engine = useRef<Stage | null>(null);
  const press = useRef({ timer: 0, x: 0, y: 0, held: false });
  const dragging = useRef(false);

  const [ready, setReady] = useState(false);
  const [open, setOpen] = useState(true);
  const [sound, setSound] = useState(false);
  const [taken, setTaken] = useState(false);
  const [over, setOver] = useState(false);
  const [knows, setKnows] = useState(false);
  const [visit, setVisit] = useState({ date: "", steps: 0 });

  useEffect(() => {
    const [section, stage, shaker, mark, words, canvas, cords] = [
      sectionRef.current,
      stageRef.current,
      shakerRef.current,
      markRef.current,
      wordsRef.current,
      canvasRef.current,
      cordsRef.current,
    ];
    if (!section || !stage || !shaker || !mark || !words || !canvas || !cords) return;

    let gone = false;
    let asked = false;
    let direct = false;
    const start = async () => {
      if (asked) return;
      asked = true;
      const [{ Stage }] = await Promise.all([
        import("@/lib/finale/stage"),
        document.fonts.ready,
      ]);
      if (gone) return;
      const badges = [idRef.current, passRef.current].flatMap((place, n) => {
        const part = (name: string) =>
          place?.querySelector<HTMLElement>(`[data-part="${name}"]`);
        const [body, back, hook, gloss] = ["body", "back", "hook", "gloss"].map(part);
        return place && body && back && hook && gloss
          ? [{ place, body, back, hook, gloss, strap: STRAPS[n] }]
          : [];
      });
      const lines = Array.from(stage.querySelectorAll("[data-line]"), (line) =>
        Array.from(line.querySelectorAll<HTMLElement>("i"))
      );
      engine.current = new Stage(
        {
          section,
          stage,
          shaker,
          mark,
          words,
          lines,
          canvas,
          cords,
          badges,
          header: () => header.current,
          photo: () => photoRef.current,
        },
        {
          onOpen: (on) => {
            setOpen(on);
            if (on) setVisit({ date: today(), steps: readSteps() });
          },
          onSound: setSound,
          onPhoto: () => setTaken(true),
        },
        still,
        direct
      );
      setReady(true);
    };
    // Without it the end of the page still stands there, finished.
    const load = () => void start().catch(() => (asked = false));

    const skip = () => {
      direct = true;
      if (engine.current) engine.current.finale?.skip();
      else load();
    };
    const onHash = () => {
      if (window.location.hash === "#contacts") skip();
    };
    finale.current = { skip };
    window.addEventListener("hashchange", onHash);
    const near = new IntersectionObserver(
      (entries) => {
        if (inSight(entries)) load();
      },
      { rootMargin: "500% 0px" }
    );
    near.observe(section);

    return () => {
      gone = true;
      near.disconnect();
      window.removeEventListener("hashchange", onHash);
      finale.current = null;
      engine.current?.destroy();
      engine.current = null;
    };
  }, [finale, header, still]);

  // ---------------------------------------------------------------- holding the stage

  const letGo = useCallback((cancelled = false) => {
    const now = press.current;
    window.clearTimeout(now.timer);
    now.timer = 0;
    if (!now.held) return;
    now.held = false;
    if (engine.current?.finale?.release(cancelled)) setKnows(true);
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || still) return;
    const onTouchMove = (event: TouchEvent) => {
      if (press.current.held && event.cancelable) event.preventDefault();
    };
    const onBlur = () => letGo(true);
    stage.addEventListener("touchmove", onTouchMove, { passive: false });
    window.addEventListener("blur", onBlur);
    return () => {
      stage.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("blur", onBlur);
      window.clearTimeout(press.current.timer);
    };
  }, [letGo, still]);

  /** Takes hold after a moment. While the last boom is still going, it tries again. */
  const grasp = (x: number, y: number, after: number, onHeld?: () => void) => {
    const now = press.current;
    now.x = x;
    now.y = y;
    window.clearTimeout(now.timer);
    const attempt = () => {
      now.timer = 0;
      if (engine.current?.finale?.begin(now.x, now.y)) {
        now.held = true;
        setOver(false);
        onHeld?.();
      } else now.timer = window.setTimeout(attempt, 100);
    };
    now.timer = window.setTimeout(attempt, after);
  };

  const down = (event: React.PointerEvent<HTMLDivElement>) => {
    const { clientX: x, clientY: y, pointerId, target, currentTarget, button } = event;
    if (still || !open || button !== 0) return;
    if ((target as Element).closest("a, button, [data-part=body], .mail__address"))
      return;
    grasp(x, y, HOLD.delay, () => {
      try {
        currentTarget.setPointerCapture(pointerId);
      } catch {
        letGo(true);
      }
    });
  };

  const move = ({ clientX: x, clientY: y, pointerType }: React.PointerEvent) => {
    const now = press.current;
    if (now.timer && Math.hypot(x - now.x, y - now.y) > SLOP) letGo(true);
    now.x = x;
    now.y = y;
    if (now.held) engine.current?.finale?.aim(x, y);
    else if (!open) engine.current?.wake();
    else if (pointerType !== "touch" && !dragging.current) {
      const on = engine.current?.finale?.stir(x, y) ?? false;
      if (on) tipRef.current?.follow(x, y);
      setOver(on);
    }
  };

  const leave = () => {
    engine.current?.finale?.leave();
    setOver(false);
  };

  const hold = (event: React.KeyboardEvent) => {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (event.repeat) return;
    const box = wordsRef.current?.getBoundingClientRect();
    if (!box) return;
    grasp(box.left + box.width / 2, box.top + box.height / 2, 0);
  };

  // ---------------------------------------------------------------- the cards

  const handle = (n: number) => ({
    onPointerDown: (event: React.PointerEvent<HTMLDivElement>) => {
      if (event.button !== 0 || (event.target as Element).closest("button")) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      dragging.current = true;
      engine.current?.rack.grab(n, event.clientX, event.clientY);
    },
    onPointerMove: (event: React.PointerEvent) => {
      if (dragging.current) engine.current?.rack.drag(event.clientX, event.clientY);
      else if (event.pointerType !== "touch")
        engine.current?.rack.look(n, event.clientX);
    },
    onPointerLeave: () => engine.current?.rack.look(n, null),
    onLostPointerCapture: () => {
      dragging.current = false;
      engine.current?.rack.letGo();
    },
  });

  const arrive = () => {
    if (open) return;
    finale.current?.skip();
    markRef.current?.scrollIntoView({ behavior: "instant", block: "start" });
  };

  const counted = useMemo(() => {
    const number = (n: number) => n.toLocaleString("en-US");
    return {
      date: visit.date,
      rows: [
        ["BALLS THROWN", number(tally.balls)],
        ["STEPS RUN", number(visit.steps)],
        ["LINES DRAWN", number(tally.lines)],
        ["BOOMS", number(tally.booms)],
      ] as Array<[string, string]>,
    };
  }, [tally, visit]);

  return (
    <section className="contacts" ref={sectionRef} aria-labelledby="contacts-heading">
      <div
        className="finale"
        ref={stageRef}
        data-open={open}
        onMouseDown={(event) => {
          // Safari would start to select text from here.
          const own = (event.target as Element).closest("a, button, .mail__address");
          if (!own) event.preventDefault();
        }}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={() => letGo()}
        onPointerCancel={() => letGo(true)}
        onPointerLeave={leave}
        onContextMenu={(event) => {
          if (press.current.held) event.preventDefault();
        }}
      >
        <div className="finale__shaker" ref={shakerRef}>
          <canvas className="finale__cords" ref={cordsRef} aria-hidden="true" />
          <Sentence rows={ENDING.hear} side="hear" />
          <Sentence rows={ENDING.seek} side="seek" />

          <div className="contacts__copy">
            <h2 className="contacts__words" id="contacts-heading" ref={wordsRef}>
              {ENDING.make.map((row) => (
                <span key={row} data-glyph-line>
                  {row}
                </span>
              ))}
            </h2>
            <div className="calm" onFocusCapture={arrive}>
              <p className="contacts__ask">{ENDING.ask}</p>
              {AVAILABILITY ? <p className="contacts__now">{AVAILABILITY}</p> : null}
              <EmailButtons />
              <WorkLinks links={SOCIALS} about="Malvin Jonathan" />
            </div>
          </div>

          <div className="badges" onFocusCapture={arrive}>
            <Badge
              tone="light"
              plate={cardLight}
              hook={hookLight}
              ref={idRef}
              {...handle(0)}
            >
              <div className="idcard">
                <p className="idcard__head">
                  <span>ID</span>
                  <span>{ID_CARD.serial}</span>
                </p>
                <Image
                  className="idcard__photo"
                  src={ID_CARD.portrait}
                  alt="Malvin Jonathan"
                  sizes="(max-width: 767px) 40vw, 220px"
                  draggable={false}
                />
                <p className="idcard__name">{ID_CARD.name}</p>
                <ul className="idcard__roles">
                  {ID_CARD.roles.map((role) => (
                    <li key={role}>{role}</li>
                  ))}
                </ul>
                <div className="idcard__foot">
                  <Barcode widths={ID_CARD.bars} className="idcard__bars" />
                  <span>ISSUED {ID_CARD.issued}</span>
                </div>
              </div>
            </Badge>
            <Badge
              tone="dark"
              plate={cardDark}
              hook={hookDark}
              ref={passRef}
              {...handle(1)}
            >
              <VisitorPass
                visit={counted}
                photo={{ taken, ref: photoRef }}
                onSave={async () => {
                  if (!engine.current) throw new Error("Not loaded yet");
                  await engine.current.save(counted);
                }}
              />
            </Badge>
          </div>

          <footer className="finale__bar">
            <span className="finale__name calm">MALVIN JONATHAN</span>
            {ready && !still ? (
              <div className="finale__controls">
                <SoundSwitch
                  on={sound}
                  onChange={(on) => engine.current?.setSound(on)}
                />
                <button
                  type="button"
                  className="finale__hint calm"
                  onFocus={arrive}
                  onKeyDown={hold}
                  onKeyUp={() => letGo()}
                  onBlur={() => letGo(true)}
                >
                  HOLD ANYWHERE FOR ANOTHER BOOM
                </button>
              </div>
            ) : null}
            <span className="finale__name calm">SURABAYA, ID</span>
          </footer>
        </div>
        {/* For whoever has no cursor, the same is written below. */}
        <HoldTip
          ref={tipRef}
          text="HOLD FOR ANOTHER BOOM"
          shown={over && !knows}
          tabIndex={-1}
          aria-hidden="true"
        />
      </div>

      <div className="finale__mark" id="contacts" ref={markRef} />
      <canvas className="finale__canvas" ref={canvasRef} aria-hidden="true" />
    </section>
  );
}
