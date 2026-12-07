"use client";
import { useEffect, useRef, useState } from "react";
import { CsvMatchResult, ResolvedInputs } from "@common/types/types";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import useLogger from "../components/hooks/use-logger";
import useSystemInfo from "@/components/hooks/use-system-info";
import { initCustomModels } from "@/components/hooks/use-custom-models";
import { TopBar } from "@/components/paramount/top-bar";
import {
  EMPTY_INPUTS,
  StartScreen,
} from "@/components/paramount/start-screen";
import { ResultsGallery } from "@/components/paramount/results-gallery";
import { SettingsScreen } from "@/components/paramount/settings-screen";
import { ParamountMark } from "@/components/paramount/paramount-logo";
import { JobOutcome, useUpscaleJob } from "@/components/paramount/use-upscale-job";
import { RemoveAreaEditor } from "@/components/paramount/remove-area-editor";
import {
  BetterImagesFinder,
  SearchState,
} from "@/components/paramount/better-images-finder";

type View = "start" | "results";

const Home = () => {
  const logit = useLogger();
  const { systemInfo } = useSystemInfo();
  initCustomModels();

  const [isLoading, setIsLoading] = useState(true);
  const [version, setVersion] = useState("");
  const [view, setView] = useState<View>("start");
  const [showSettings, setShowSettings] = useState(false);
  const [inputs, setInputs] = useState<ResolvedInputs>(EMPTY_INPUTS);
  const [outcome, setOutcome] = useState<JobOutcome | null>(null);
  /** Areas (logos) to remove, per image path, as PNG data URLs. */
  const [masks, setMasks] = useState<Record<string, string>>({});
  const [editingMasks, setEditingMasks] = useState(false);
  /** An attached product CSV and its rows matched to the images. */
  const [csv, setCsv] = useState<{ path: string; match: CsvMatchResult } | null>(null);
  /** Original image path -> higher-res image chosen to process instead. */
  const [replacements, setReplacements] = useState<Record<string, string>>({});
  const [searchResults, setSearchResults] = useState<Record<string, SearchState>>({});
  const [findingImages, setFindingImages] = useState(false);

  const imagesOf = (i: ResolvedInputs) => [
    ...i.images,
    ...i.folders.flatMap((folder) => folder.images),
  ];
  const allImages = imagesOf(inputs);

  const csvRequest = useRef(0);
  const attachCsv = async (path: string, images = allImages) => {
    const request = ++csvRequest.current;
    const match: CsvMatchResult = await window.electron.invoke(
      ELECTRON_COMMANDS.CSV_MATCH,
      { csvPath: path, images },
    );
    // A newer match (e.g. images and CSV dropped together) wins.
    if (request === csvRequest.current) setCsv({ path, match });
    return match;
  };

  // New inputs start with nothing marked or swapped. An attached CSV is
  // matched again to the new images, or dropped when the list is cleared.
  const changeInputs = (next: ResolvedInputs) => {
    setInputs(next);
    setMasks({});
    setReplacements({});
    setSearchResults({});
    const images = imagesOf(next);
    if (images.length === 0) {
      csvRequest.current++;
      setCsv(null);
    }
    else if (csv) attachCsv(csv.path, images);
  };

  // A swapped image needs its logos marking again.
  const changeReplacements = (next: Record<string, string>) => {
    const changed = Object.keys({ ...replacements, ...next }).filter(
      (image) => replacements[image] !== next[image],
    );
    if (changed.length) {
      setMasks((m) => {
        const kept = { ...m };
        for (const image of changed) delete kept[image];
        return kept;
      });
    }
    setReplacements(next);
  };

  const { run, stop, running, progress } = useUpscaleJob();

  useEffect(() => {
    window.electron
      .getAppVersion()
      .then((v) => setVersion((v ?? "").split(" ")[0]))
      .catch(() => {});
    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (systemInfo) logit("💻 System Info:", JSON.stringify(systemInfo));
  }, [systemInfo]);

  const onRun = async () => {
    setShowSettings(false);
    // Only send masks for images that are still in the job.
    const inJob = new Set(allImages);
    const jobMasks = Object.fromEntries(
      Object.entries(masks).filter(([image]) => inJob.has(image)),
    );
    const jobReplacements = Object.fromEntries(
      Object.entries(replacements).filter(([image]) => inJob.has(image)),
    );
    const result = await run(inputs, jobMasks, jobReplacements);
    setOutcome(result);
    setView("results");
  };

  const onDone = () => {
    changeInputs(EMPTY_INPUTS);
    setOutcome(null);
    setView("start");
  };

  if (isLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-pd-card">
        <ParamountMark className="h-16 w-auto animate-pulse" />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-pd-card font-sans">
      <TopBar
        version={version}
        inSettings={showSettings}
        onSettings={() => setShowSettings((v) => !v)}
      />
      {showSettings ? (
        <SettingsScreen version={version} />
      ) : view === "results" && outcome ? (
        <ResultsGallery outcome={outcome} onDone={onDone} />
      ) : (
        <StartScreen
          inputs={inputs}
          setInputs={changeInputs}
          onRun={onRun}
          markedCount={allImages.filter((image) => masks[image]).length}
          onRemoveLogos={() => setEditingMasks(true)}
          csv={csv?.match ?? null}
          onCsv={attachCsv}
          onRemoveCsv={() => {
            csvRequest.current++;
            setCsv(null);
          }}
          replacedCount={allImages.filter((image) => replacements[image]).length}
          onFindImages={() => setFindingImages(true)}
          onStop={stop}
          onOpenSettings={() => setShowSettings(true)}
          running={running}
          progress={progress}
        />
      )}
      {editingMasks && allImages.length > 0 && (
        <RemoveAreaEditor
          images={allImages}
          masks={masks}
          replacements={replacements}
          onChange={setMasks}
          onClose={() => setEditingMasks(false)}
        />
      )}
      {findingImages && csv && (
        <BetterImagesFinder
          images={allImages}
          products={csv.match.matches}
          results={searchResults}
          setResults={setSearchResults}
          replacements={replacements}
          setReplacements={changeReplacements}
          onClose={() => setFindingImages(false)}
        />
      )}
    </div>
  );
};

export default Home;
