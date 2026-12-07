"use client";
import { useEffect, useState } from "react";
import { ResolvedInputs } from "@common/types/types";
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

  const allImages = [
    ...inputs.images,
    ...inputs.folders.flatMap((folder) => folder.images),
  ];

  // New inputs start with nothing marked.
  const changeInputs = (next: ResolvedInputs) => {
    setInputs(next);
    setMasks({});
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
    const result = await run(inputs, jobMasks);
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
          onChange={setMasks}
          onClose={() => setEditingMasks(false)}
        />
      )}
    </div>
  );
};

export default Home;
