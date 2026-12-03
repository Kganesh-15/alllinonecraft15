// import { AiDashboard } from "./components/AiDashboard.jsx";

// export default function App() {
//   return (
//     <main>
//       <AiDashboard />
//     </main>
//   );
// }





import { lazy, Suspense, useCallback, useState } from "react";
import WelcomePage from "./components/WelcomePage.jsx";
import PlotCraftMuse from "./components/PlotCraftMuse.jsx";

const AiDashboard = lazy(() =>
  import("./components/AiDashboard.jsx").then((module) => ({
    default: module.AiDashboard,
  }))
);

export default function App() {
  const [showDashboard, setShowDashboard] = useState(false);
  const [initialTool, setInitialTool] = useState(null);
  const [initialPrompt, setInitialPrompt] = useState("");
  const [initialVoiceReplies, setInitialVoiceReplies] = useState(false);
  const [museOpen, setMuseOpen] = useState(false);
  const [musePageContext, setMusePageContext] = useState("Landing page: Home");
  const updateMusePageContext = useCallback((context) => setMusePageContext(context), []);
  const createWithMuse = useCallback((toolName, promptText, voiceReplies) => {
    setInitialTool(toolName || null);
    setInitialPrompt(String(promptText || "").trim());
    setInitialVoiceReplies(Boolean(voiceReplies));
    setMuseOpen(false);
    setShowDashboard(true);
  }, []);

  return (
    <>
      {showDashboard ? (
        <Suspense
          fallback={
            <main className="grid min-h-screen place-items-center bg-slate-950 text-white">
              <div role="status" className="flex items-center gap-3 text-sm font-semibold">
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-violet-300/30 border-t-violet-300" />
                Opening your creative workspace…
              </div>
            </main>
          }
        >
          <main>
            <AiDashboard
              initialTool={initialTool}
              initialPrompt={initialPrompt}
              initialVoiceReplies={initialVoiceReplies}
              onOpenMuse={() => setMuseOpen(true)}
              onPageContextChange={updateMusePageContext}
            />
          </main>
        </Suspense>
      ) : (
        <WelcomePage
          onExplore={(toolName, promptText = "", voiceReplies = false) => {
            setInitialTool(toolName || null);
            setInitialPrompt(promptText.trim());
            setInitialVoiceReplies(voiceReplies);
            setShowDashboard(true);
          }}
          onOpenMuse={() => setMuseOpen(true)}
          onPageContextChange={updateMusePageContext}
        />
      )}
      <PlotCraftMuse
        open={museOpen}
        onOpenChange={setMuseOpen}
        pageContext={musePageContext}
        onCreate={createWithMuse}
      />
    </>
  );
}