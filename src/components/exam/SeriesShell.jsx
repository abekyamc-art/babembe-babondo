import React, { useEffect, useRef, useState } from "react";
import ExamEpisodes from "./ExamEpisodes";
import ExamHeader from "./ExamHeader";
import ExamLeaderboard from "./ExamLeaderboard";
import ExamProgress from "./ExamProgress";
import ExamQuestionCard from "./ExamQuestionCard";
import ExamResults from "./ExamResults";
import ExamPrizes from "./ExamPrizes";
import ExamSeasons from "./ExamSeasons";
import ExamAccessToggle from "./ExamAccessToggle";
import ExamAdminReset from "./ExamAdminReset";
import { reportOf, scoreOf, pointsOf } from "@/lib/examSession";
import { EXAM_SEASONS, episodeSize, episodesInSeason, seasonByNo, seasonShown } from "@/lib/examSeasons";
import { episodeIdea } from "@/lib/examThemes";
import { loadStudentProgress, saveStudentProgress } from '@/lib/examProgressSync';
import {
  attemptsOf,
  episodeOpen,
  loadAttempt,
  loadProgress,
  recordFinish,
  saveAttempt,
  startEpisode,
} from "@/lib/examProgress";
import { saveScore } from "@/lib/examLeaderboard";
import { rewardOf } from "@/lib/examRewards";
import { grantMissingCodes } from "@/lib/trophyCodes";
import { loadExamPool } from "@/lib/examPool";
import { loadExamAccess, useExamAccess, useExamAdmin } from "@/lib/examAccess";
import "@/exam.css";

// a season still waiting for its own list of words is not one a student can play, so it is not counted
const PLAYABLE = EXAM_SEASONS.filter((season) => !season.waiting);

const HEAD = {
  title: "GLOIRE AI",
  subtitle: `Learning & Challenges · ${PLAYABLE.length} seasons · 10 questions per episode`,
  system: "Kibembe Learning & Challenge System",
  credit: "Created by Gloire Sadiki Asende.",
  closeLabel: "Close the examination",
};

/**
 * The one examination of the app, taken season by season and episode by episode: the seasons, the
 * hundred episodes of one of them, the paper being taken, the report of a finished one, and the public
 * leaderboard.
 *
 * Completed episodes cannot be replayed, even after a low score. Finishing opens the next episode.
 * Progress is scoped to each student and synced to their account, and scores update the leaderboard.
 */
export default function SeriesShell({ open, onClose }) {
  const [progress, setProgress] = useState({ passed: {}, taken: {}, completed: {} });
  const [attempt, setAttempt] = useState(null);
  const [resume, setResume] = useState(null);
  const [season, setSeason] = useState(1);
  const [view, setView] = useState("seasons");
  const [loading, setLoading] = useState(true);
  const [syncError, setSyncError] = useState('');
  const [saving, setSaving] = useState(false);
  // the run that has just been closed by passing the whole examination, and the codes it handed over
  const [restarted, setRestarted] = useState(false);
  const [granted, setGranted] = useState([]);
  // the finish of one attempt is written down once, never twice however the screen redraws
  const written = useRef("");
  // an admin who has opened the whole examination is reading it, not standing in it
  const openAll = useExamAccess();
  // the seasons this person is met with: every season of the examination is met by everyone alike
  const admin = useExamAdmin();
  const shownSeasons = EXAM_SEASONS.filter(
    (season) => !season.waiting && seasonShown(season.no, admin)
  ).length;

  // Each time the examination is opened: what stands passed on this phone, the episode left
  // half-answered, and the season it belongs to.
  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setSyncError('');
    setAttempt(null);
    setResume(null);
    setView('seasons');
    written.current = '';
    setRestarted(false);
    setGranted([]);
    // the confirmed words are read before any paper is drawn, so no episode is opened on the written
    // lists while the document's own words are still on their way
    Promise.all([loadExamPool().catch(() => null), loadStudentProgress(), loadExamAccess()]).then(([, held]) => {
      if (!active) return;
      const half = loadAttempt();
      setProgress(held);
      setResume(half);
      setSeason(half?.season || 1);
      setLoading(false);
    }).catch(() => { if (active) setSyncError('Your saved progress could not be loaded. Close and reopen to try again.'); });
    return () => { active = false; };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  const finished = !!attempt && attempt.at >= attempt.questions.length;
  const report = finished ? reportOf(attempt) : null;

  useEffect(() => {
    if (!finished || written.current === attempt.id) return;
    written.current = attempt.id;
    // An attempt taken with unrestricted access is read, not written: the paper is marked and its report
    // shown, and nothing of it is written down — not on the phone, not with the account, and not on the
    // leaderboard. The episode stays open to be read again.
    if (openAll) {
      setResume(null);
      return;
    }
    const held = recordFinish(attempt.season, attempt.episode, reportOf(attempt));
    // a progress carrying the moment of a restart is a run just closed: the whole examination was passed
    const closed = !!held.reset_at;
    setProgress(held);
    setResume(null);
    setRestarted(closed);
    persistFinish(held, closed);
  }, [finished, attempt, openAll]);

  // A closed run hands over every code it won and never took before the shelf is left behind, so starting
  // again takes nothing away from the student.
  const persistFinish = async (held, closed = false) => {
    setSaving(true);
    setSyncError('');
    try {
      if (closed) setGranted(await grantMissingCodes(PLAYABLE.map((season) => season.no)));
      await saveStudentProgress(held);
      await saveScore(held);
    } catch {
      setSyncError('Your result is saved on this device, but account syncing failed. Please retry.');
    } finally { setSaving(false); }
  };

  if (!open) return null;

  const seasonOf =
    (attempt ? seasonByNo(attempt.season) : seasonByNo(season)) || EXAM_SEASONS[0];

  // A paper that reached more than eighty per cent of its points closes the episode and opens the one
  // after it, and the hundredth pass of a season opens the season after it. A paper that fell short
  // stays open, so the same episode can be taken again.
  const nextNo = attempt ? attempt.episode + 1 : 0;
  const went = !!report?.passed;
  const nextOpen = !!attempt && went && nextNo <= episodesInSeason(attempt.season);
  // the season standing after this one in the examination's own order, whatever number it goes by, so a
  // season numbered past the ones that are there is still reached when the season before it is complete
  const afterAt = EXAM_SEASONS.findIndex((held) => held.no === attempt?.season) + 1;
  // a season still waiting for its own list of words is stepped over, so the season after this one is the
  // next one that is really played
  const after =
    EXAM_SEASONS.slice(afterAt).find(
      (held) => !held.waiting && seasonShown(held.no, admin)
    ) || null;
  const seasonAfter = attempt && went && !nextOpen && afterAt > 0 ? after : null;
  const again = !!attempt && !went;
  // the note is written from a finished paper's report, so it stands empty while the paper is still open
  const note = !report
    ? ''
    : openAll
      ? 'Unrestricted access is on — this attempt was read, not written: nothing of it stands in your progress or on the leaderboard, and every season and episode stays open to read.'
      : restarted
        ? `You have passed every episode of all ${PLAYABLE.length} seasons — the whole examination. It starts again now at season 1, episode 1, and nothing you have won is taken away: your cups and every code you took stay with your account.${granted.length ? ` The codes you had not yet taken are yours here: ${granted.map((no) => `season ${no} — ${rewardOf(no)}`).join('; ')}.` : ''}`
        : went
        ? nextOpen
          ? `Episode ${attempt.episode} is passed and is now closed. Episode ${nextNo} is next.`
          : seasonAfter ? `Season ${attempt.season} is complete — its gold trophy now stands on the prize shelf. Season ${seasonAfter.no} is next.`
            : "All available seasons are complete, and every season's gold trophy stands on the prize shelf. Passed episodes will not be repeated."
        : `You scored ${report.percent}% of ${report.total} points — more than 80% opens the next episode. Take episode ${attempt.episode} again.`;

  // An episode is opened whatever the account syncing is doing: a slow or a failed save is written down
  // and retried, but it never stands between the student and the episode they have just earned.
  const openEpisode = (no, seasonNo = season) => {
    // an episode of a season this person is not met with is never opened
    if (loading || !seasonShown(seasonNo, admin) || !episodeOpen(loadProgress(), seasonNo, no)) return;
    const fresh = startEpisode(seasonNo, no);
    if (!fresh) return;
    written.current = '';
    setSeason(seasonNo);
    setResume(null);
    setAttempt(fresh);
  };

  const openSeason = (no) => {
    setResume(null);
    setSeason(no);
    setView("episodes");
  };

  const resumeEpisode = () => {
    if (
      !resume ||
      !seasonShown(resume.season, admin) ||
      !episodeOpen(loadProgress(), resume.season, resume.episode)
    ) { return; }
    setSeason(resume.season);
    setAttempt(resume);
  };

  // back to the season's own paper of episodes: an episode left half-answered is kept, so it waits to be
  // taken up again where it was left
  const backToEpisodes = () => {
    if (attempt && attempt.at < attempt.questions.length) saveAttempt(attempt);
    const at = attempt ? attempt.season : season;
    setAttempt(null);
    setResume(loadAttempt());
    setProgress(loadProgress());
    setSeason(at);
    setView("episodes");
  };

  // A question of choices is answered by picking one and earns its own single point. The picture puzzle
  // is answered by tapping: every difference found is a point of its own, and it is passed only when they
  // have all been found.
  const choose = (choice) => {
    setAttempt((held) => {
      if (!held || held.marks[held.at]) return held;
      const question = held.questions[held.at];
      const mark =
        typeof choice === "object" && choice !== null
          ? { chosen: -1, got: choice.got, of: choice.of, ok: choice.got >= choice.of }
          : { chosen: choice, ok: choice === question.correct };
      return saveAttempt({ ...held, marks: { ...held.marks, [held.at]: mark } });
    });
  };

  // Every slide of the number puzzle is written into the attempt itself, so leaving the paper — or
  // refreshing the page — brings back the same arrangement at the same move count, and the board is only
  // ever shuffled again when a genuinely new attempt is begun.
  const keepBoard = (at, board, moves) => {
    setAttempt((held) => {
      if (!held) return held;
      const questions = held.questions.map((question, index) =>
        index === at ? { ...question, puzzle: { ...question.puzzle, board, moves } } : question
      );
      return saveAttempt({ ...held, questions });
    });
  };

  const goNext = () => {
    setAttempt((held) =>
      held && held.marks[held.at] ? saveAttempt({ ...held, at: held.at + 1 }) : held
    );
  };

  return (
    <div
      className="exam-shell"
      role="dialog"
      aria-modal="true"
      aria-label="GLOIRE AI Kibembe examination seasons"
    >
      <div className="exam-scroll">
        <div className="exam-inner">
          <ExamHeader
            {...HEAD}
            subtitle={`Learning & Challenges · ${shownSeasons} seasons · ${episodeSize()} questions per episode`}
            onClose={onClose}
          />

          {syncError ? <p className="exam-empty" role="alert">{syncError}</p> : null}
          {saving ? <p className="exam-empty" role="status">Saving your completed episode…</p> : null}
          {syncError && finished ? <button type="button" className="exam-next" disabled={saving} onClick={() => persistFinish(progress)}>Retry saving progress</button> : null}
          {loading ? <p className="exam-empty" role="status">Loading your saved progress…</p> : attempt ? (
            finished ? (
              <ExamResults
                report={report}
                note={note}
                onNext={restarted ? () => openEpisode(1, 1) : nextOpen ? () => openEpisode(nextNo, attempt.season) : seasonAfter ? () => openEpisode(1, seasonAfter.no) : again ? () => openEpisode(attempt.episode, attempt.season) : null}
                nextLabel={restarted ? 'Start again at season 1' : nextOpen ? `Go to episode ${nextNo}` : seasonAfter ? `Start season ${seasonAfter.no}` : again ? `Try episode ${attempt.episode} again` : ''}
                onLevels={backToEpisodes}
              />
            ) : (
              <>
                <p className="exam-count">
                  Season {attempt.season} · Episode {attempt.episode} · {seasonOf.title}
                </p>
                {episodeIdea(attempt.season, attempt.episode) ? (
                  <p className="exam-ep-note">
                    This episode: {episodeIdea(attempt.season, attempt.episode)}
                  </p>
                ) : null}
                <ExamProgress
                  at={attempt.at}
                  total={attempt.questions.length}
                  answered={Object.keys(attempt.marks || {}).length}
                  score={scoreOf(attempt)}
                  possible={attempt.questions.reduce((sum, question) => sum + pointsOf(question), 0)}
                />
                <ExamQuestionCard
                  question={attempt.questions[attempt.at]}
                  mark={attempt.marks[attempt.at] || null}
                  at={attempt.at}
                  total={attempt.questions.length}
                  score={scoreOf(attempt)}
                  answered={Object.keys(attempt.marks || {}).length}
                  onChoose={choose}
                  onNext={goNext}
                  isLast={attempt.at === attempt.questions.length - 1}
                  onBoard={keepBoard}
                />
                <div className="exam-tools">
                  <button type="button" className="exam-ghost" onClick={backToEpisodes}>
                    Back to episodes
                  </button>
                  <span className="exam-credit">
                    {episodeSize(seasonOf, attempt.episode)} questions · attempt{" "}
                    {attemptsOf(progress, attempt.season, attempt.episode) + 1} · no daily limit
                  </span>
                </div>
              </>
            )
          ) : view === "prizes" ? (
            <ExamPrizes progress={progress} onBack={() => setView("seasons")} />
          ) : view === "board" ? (
            <ExamLeaderboard onBack={() => setView("seasons")} />
          ) : view === "episodes" ? (
            <ExamEpisodes
              season={seasonOf}
              progress={progress}
              onOpen={openEpisode}
              onBack={() => setView("seasons")}
            />
          ) : (
            <>
              <ExamAccessToggle />
              <ExamAdminReset />
              <ExamSeasons
                progress={progress}
                resume={resume}
                onOpenSeason={openSeason}
                onResume={resumeEpisode}
                onBoard={() => setView("board")}
                onPrizes={() => setView("prizes")}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}