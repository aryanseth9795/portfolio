"use client";

import { useRef, useState, type ReactNode } from "react";
import {
  motion,
  useMotionValueEvent,
  useScroll,
  useTransform,
  type MotionValue,
} from "framer-motion";
import { ArrowUpRight, Check, Github } from "lucide-react";
import { projects } from "@/lib/data";
import { useCopy } from "@/lib/copy";
import { useMedia } from "@/lib/useMedia";
import { useMode } from "@/components/mode/ModeProvider";

/**
 * JobberAI, explained by running one application through it.
 *
 * On wide screens the scene pins and the scroll position drives a stack of
 * sheets, one per pipeline step. On small screens, and under reduced motion,
 * the same five steps are a plain list.
 *
 * The job post is a made-up example and is labelled as one. Everything said
 * about Aryan's work traces to lib/data.ts.
 */

export const STORY_PROJECT = "JobberAI";
const project = projects.find((p) => p.name === STORY_PROJECT)!;

/* ─── Sheet contents ─── */

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="story-row">
      <span>{label}</span>
      <span>{children}</span>
    </div>
  );
}

function Extract() {
  return (
    <>
      <p className="story-post">
        We&apos;re hiring a <mark>backend engineer</mark> to build APIs in{" "}
        <mark>Python and FastAPI</mark>. You&apos;ll work with{" "}
        <mark>Redis</mark> and event-driven services. Write to{" "}
        <mark>jobs@example.com</mark>.
      </p>
      <Row label="Role">Backend engineer</Row>
      <Row label="Stack">Python, FastAPI, Redis</Row>
      <Row label="Send to">jobs@example.com</Row>
    </>
  );
}

function Retrieve() {
  return (
    <>
      <Row label="Stock Labs">
        Redis Pub/Sub price feed, validated at 1,000 concurrent users
      </Row>
      <Row label="JobberAI">FastAPI backend for a LangGraph agent</Row>
      <Row label="UltraTech">
        GenAI apps in Python, deployed to production on Azure
      </Row>
      <p className="story-note">
        Closest matches from my resume and projects, stored in ChromaDB.
      </p>
    </>
  );
}

function Dedupe() {
  return (
    <>
      <Row label="This post">Backend engineer, Python and FastAPI</Row>
      <Row label="Nearest sent">Frontend engineer, React</Row>
      <p className="story-verdict">
        <Check size={16} aria-hidden="true" /> New role, so it continues
      </p>
      <p className="story-note">
        Posts are compared by meaning, so a reworded repost is still caught.
      </p>
    </>
  );
}

function Draft() {
  return (
    <>
      <Row label="To">jobs@example.com</Row>
      <Row label="Subject">Backend engineer: FastAPI and Redis</Row>
      <p className="story-mail">
        Hello, I build Python and FastAPI services. In Stock Labs I used Redis
        Pub/Sub to separate the live price feed from portfolio updates, and
        validated it at 1,000 concurrent users. My resume is attached.
      </p>
    </>
  );
}

function Approve() {
  const [sent, setSent] = useState(false);
  return (
    <>
      <Row label="To">jobs@example.com</Row>
      <Row label="Subject">Backend engineer: FastAPI and Redis</Row>
      <Row label="Attached">resume.pdf</Row>
      <div className="story-approve">
        <button type="button" onClick={() => setSent((s) => !s)}>
          {sent ? (
            <>
              <Check size={16} aria-hidden="true" /> Approved
            </>
          ) : (
            "Approve"
          )}
        </button>
        <span className="story-note" role="status">
          {sent
            ? "In the real app, this is when the email goes out."
            : "Nothing is sent until someone presses this. Try it."}
        </span>
      </div>
    </>
  );
}

const STEPS: {
  title: string;
  body: string;
  sheet: string;
  Content: () => ReactNode;
}[] = [
  {
    title: "Read the job post",
    body: "Gemini Flash turns pasted text or a screenshot into structured fields, with over 95% field-level accuracy.",
    sheet: "Job post",
    Content: Extract,
  },
  {
    title: "Find the relevant experience",
    body: "A semantic search over my resume and projects picks what matters for this role.",
    sheet: "Matching experience",
    Content: Retrieve,
  },
  {
    title: "Check for duplicates",
    body: "Vector similarity stops the same job from being applied to twice.",
    sheet: "Duplicate check",
    Content: Dedupe,
  },
  {
    title: "Write the email",
    body: "The draft is written for this post, from the experience it just found.",
    sheet: "Draft email",
    Content: Draft,
  },
  {
    title: "Wait for approval",
    body: "A person reviews every draft before it goes out.",
    sheet: "Ready to review",
    Content: Approve,
  },
];

const N = STEPS.length;

/* ─── Shared pieces ─── */

function Intro() {
  const copy = useCopy();
  return (
    <div className="story-intro">
      <h3>
        <span>JobberAI applies for jobs.</span>{" "}
        <span>A person approves every one.</span>
      </h3>
      <p>
        Follow one example application through its five steps. Each one
        takes under 60 seconds instead of 10 minutes.
      </p>
      <div className="story-links">
        <a href={project.link} target="_blank" rel="noopener noreferrer">
          {copy.projects.liveLabel} <ArrowUpRight size={15} aria-hidden="true" />
        </a>
        <a href={project.github} target="_blank" rel="noopener noreferrer">
          <Github size={15} aria-hidden="true" /> {copy.projects.codeLabel}
        </a>
        <a href="#all-projects">Skip to all projects</a>
      </div>
    </div>
  );
}

function SheetBody({ step }: { step: (typeof STEPS)[number] }) {
  const { Content } = step;
  return (
    <>
      <div className="story-sheet-title">{step.sheet}</div>
      <div className="story-sheet-body">
        <Content />
      </div>
    </>
  );
}

/* ─── Pinned version ─── */

/** Scroll progress to step position, with a hold on every step so each sheet
 *  can be read before the next one arrives. */
const HOLD_IN = STEPS.flatMap((_, i) => [
  i === 0 ? 0 : i / N + 0.045,
  i === N - 1 ? 1 : (i + 1) / N - 0.045,
]);
const HOLD_OUT = STEPS.flatMap((_, i) => [i, i]);

function Sheet({
  index,
  active,
  pos,
}: {
  index: number;
  active: boolean;
  pos: MotionValue<number>;
}) {
  // d < 0: still to come, below and tipped toward the viewer.
  // d > 0: done, receding up and back behind the current sheet.
  const y = useTransform(pos, (p) => {
    const d = p - index;
    return d < 0 ? -d * 340 : -d * 34;
  });
  const z = useTransform(pos, (p) => {
    const d = p - index;
    return d < 0 ? -d * 110 : -d * 80;
  });
  const rotateX = useTransform(pos, (p) => Math.min(0, p - index) * 22);
  const opacity = useTransform(pos, (p) => {
    const d = p - index;
    // Solid well before it overlaps the current sheet, so text never mixes.
    if (d < 0) return Math.min(1, Math.max(0, (1 + d) / 0.3));
    return Math.max(0, 1 - Math.max(0, d - 1) * 0.45);
  });
  const filter = useTransform(
    pos,
    (p) => `brightness(${1 - Math.min(0.6, Math.max(0, p - index) * 0.32)})`,
  );

  return (
    <motion.div
      className="story-sheet"
      inert={!active}
      style={{ y, z, rotateX, opacity, filter, zIndex: index }}
    >
      <SheetBody step={STEPS[index]} />
    </motion.div>
  );
}

function PinnedStory() {
  const track = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const { scrollYProgress } = useScroll({
    target: track,
    offset: ["start start", "end end"],
  });
  const pos = useTransform(scrollYProgress, HOLD_IN, HOLD_OUT);
  const fill = useTransform(pos, [0, N - 1], [0, 1]);

  useMotionValueEvent(pos, "change", (p) => setActive(Math.round(p)));

  const goTo = (i: number) => {
    const el = track.current;
    if (!el) return;
    const top = el.getBoundingClientRect().top + window.scrollY;
    const travel = el.offsetHeight - window.innerHeight;
    window.scrollTo({ top: top + travel * ((i + 0.5) / N), behavior: "smooth" });
  };

  return (
    <div ref={track} className="story-track">
      <div className="story-pin">
        <div className="story-left">
          <Intro />
          <ol className="story-steps">
            <motion.span
              aria-hidden="true"
              className="story-fill"
              style={{ scaleY: fill }}
            />
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                data-state={i === active ? "active" : i < active ? "done" : "next"}
              >
                <button
                  type="button"
                  onClick={() => goTo(i)}
                  aria-current={i === active ? "step" : undefined}
                >
                  {step.title}
                </button>
                <div className="story-step-body">
                  <p>{step.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className="story-stage">
          {STEPS.map((step, i) => (
            <Sheet key={step.title} index={i} active={i === active} pos={pos} />
          ))}
        </div>
      </div>
    </div>
  );
}

/* ─── Plain version ─── */

function StackedStory() {
  return (
    <div className="story-plain">
      <Intro />
      <ol>
        {STEPS.map((step, i) => (
          <li key={step.title}>
            <h4>
              {i + 1}. {step.title}
            </h4>
            <p>{step.body}</p>
            <div className="story-sheet">
              <SheetBody step={step} />
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

/* ─── */

const WIDE = "(min-width: 960px) and (min-height: 640px)";

export default function PipelineStory() {
  const wide = useMedia(WIDE, true);
  const { reducedMotion } = useMode();
  return wide && !reducedMotion ? <PinnedStory /> : <StackedStory />;
}
