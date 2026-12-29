import React, { useEffect, useMemo, useState } from "react";

import { Layout, type View } from "./Layout";
import { OverviewPage } from "./OverviewPage";
import { TraceabilityPage } from "./TraceabilityPage";
import { VersionDiffPage } from "./VersionDiffPage";
import { PreviewRouteNotice } from "./PreviewRouteNotice";
import { EntryPages } from "./entry/EntryPages";
import { LibraryPage } from "./library/LibraryPage";
import { libraryHash } from "./library/route";
import { ToolPage } from "./tools/ToolPage";
import { TaskPage } from "./tasks/TaskPage";
import { ChatPage } from "./chat/ChatPage";
import { ImportPage } from "./imports/ImportPage";
import { ContextPage } from "./context/ContextPage";
import { contextHash } from "./context/route";
import { SearchPage } from "./search/SearchPage";
import { DiffPage } from "./comparison/DiffPage";
import { DocumentPage } from "./documents/DocumentPage";
import { EvidencePage } from "./evidence/EvidencePage";
import { initialHash, isReplayPreview, previewRouteAllowed } from "./preview";
import { EvaluationPage } from "./evaluation/EvaluationPage";
import { GuidePage } from "./evaluation/GuidePage";
import { LifecyclePage } from "./management/LifecyclePage";
import { ManagementRuntimeProvider } from "./management/runtime";
import { useWorkbenchShortcuts } from "./shared/shortcuts";
import { ChangesPage } from "./mutations/ChangesPage";
import {
  changesHash,
  demoHash,
  evaluationHash,
  getBreadcrumbMeta,
  guideHash,
  isEvaluationRoute,
  isGuideRoute,
  isLifecycleRoute,
  lifecycleEntryHash,
  parseHashRoute,
  replayEntryHash,
  type HashRoute,
} from "./management/route";

function currentHash(): string {
  return initialHash(typeof window === "undefined" ? "" : window.location.hash);
}

const App: React.FC = () => {
  useWorkbenchShortcuts();
  const [route, setRoute] = useState<HashRoute>(() => parseHashRoute(currentHash()));
  const preview = isReplayPreview();
  const allowed = previewRouteAllowed(route, preview);

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    const handleHashChange = () => setRoute(parseHashRoute(currentHash()));
    handleHashChange();
    window.addEventListener("hashchange", handleHashChange);
    return () => window.removeEventListener("hashchange", handleHashChange);
  }, []);

  const breadcrumb = useMemo(() => {
    const meta = getBreadcrumbMeta(route);
    return preview && (route.view === "home" || route.view === "connection")
      ? { ...meta, tone: "replay" as const } : meta;
  }, [route, preview]);
  const currentView: View = route.view;
  const isManagement = isLifecycleRoute(route) || isEvaluationRoute(route) || isGuideRoute(route);
  const managementMode = preview ? "replay" : isManagement ? route.mode : "live";
  const runtimeMode = preview || (managementMode === "replay" && !(isManagement && route.kind === "invalid"))
    ? "replay"
    : "live";

  const handleViewChange = (view: View) => {
    if (typeof window === "undefined") return;
    if (view === "home" || view === "connection") window.location.hash = `#${view}`;
    else if (view === "chat") window.location.hash = `#chat?mode=${preview || managementMode === "replay" ? "sample" : "live"}`;
    else if (view === "library" || view === "document" || view === "comparison") window.location.hash = libraryHash({ mode: preview || managementMode === "replay" ? "sample" : "live" });
    else if (view === "tools") window.location.hash = `#tools?mode=${preview || managementMode === "replay" ? "sample" : "live"}`;
    else if (view === "tasks") window.location.hash = `#tasks?mode=${preview || managementMode === "replay" ? "sample" : "live"}`;
    else if (view === "import") window.location.hash = `#import?mode=${preview || managementMode === "replay" ? "sample" : "live"}`;
    else if (view === "context") window.location.hash = contextHash(preview || managementMode === "replay" ? "sample" : "live");
    else if (view === "search" || view === "evidence") window.location.hash = `#search?mode=${preview || managementMode === "replay" ? "sample" : "live"}`;
    else if (view === "lifecycle") window.location.hash = lifecycleEntryHash({ mode: managementMode });
    else if (view === "evaluation") window.location.hash = evaluationHash({ mode: managementMode });
    else if (view === "guide") window.location.hash = guideHash({ mode: managementMode });
    else if (view === "changes") window.location.hash = preview ? replayEntryHash() : changesHash();
    else window.location.hash = demoHash(view);
  };

  const navigate = (hash: string) => {
    if (typeof window === "undefined") return;
    window.location.hash = hash;
  };

  const content = !allowed ? (
    <PreviewRouteNotice />
  ) : route.view === "home" || route.view === "connection" ? (
    <EntryPages page={route.view} preview={preview} />
  ) : route.view === "changes" ? (
    <ChangesPage navigate={navigate} route={route} />
  ) : route.view === "library" ? (
    <LibraryPage route={route} preview={preview} />
  ) : route.view === "tools" ? (
    <ToolPage route={route} preview={preview} />
  ) : route.view === "chat" ? (
    <ChatPage route={route} preview={preview} />
  ) : route.view === "tasks" ? (
    <TaskPage route={route} preview={preview} />
  ) : route.view === "import" ? (
    <ImportPage route={route} preview={preview} />
  ) : route.view === "context" ? (
    <ContextPage route={route} preview={preview} />
  ) : route.view === "search" ? (
    <SearchPage route={route} preview={preview} />
  ) : route.view === "comparison" ? (
    <DiffPage route={route} preview={preview} />
  ) : route.view === "document" ? (
    <DocumentPage route={route} preview={preview} />
  ) : route.view === "evidence" ? (
    <EvidencePage route={route} preview={preview} />
  ) : isLifecycleRoute(route) ? (
    <LifecyclePage navigate={navigate} route={route} />
  ) : isEvaluationRoute(route) ? (
    <EvaluationPage navigate={navigate} route={route} />
  ) : isGuideRoute(route) ? (
    <GuidePage navigate={navigate} route={route} />
  ) : route.view === "trace" ? (
    <TraceabilityPage />
  ) : route.view === "diff" ? (
    <VersionDiffPage />
  ) : (
    <OverviewPage />
  );

  const layout = (
      <Layout
        currentSection={allowed ? breadcrumb.section : "只读预览"}
        currentTitle={allowed ? breadcrumb.title : "此入口不在预览范围"}
        currentTone={allowed ? breadcrumb.tone : "replay"}
        currentView={currentView}
        onViewChange={handleViewChange}
        replayHref={replayEntryHash()}
        replayOnly={preview}
      >
        {content}
      </Layout>
  );
  return route.view === "chat" || route.view === "home" || route.view === "connection" || route.view === "library" || route.view === "import" || route.view === "search" || route.view === "evidence" || route.view === "document" || route.view === "comparison" || route.view === "context" || route.view === "tasks" || route.view === "tools"
    ? layout : <ManagementRuntimeProvider mode={runtimeMode}>{layout}</ManagementRuntimeProvider>;
};

export default App;
