import React, { useEffect } from 'react';
import { ChevronLeft, ChevronRight, ChevronDown, ChevronUp, Smartphone, LayoutDashboard } from 'lucide-react';
import { startSimLoop, useSimStore } from './store/simStore';
import { t } from './i18n';
import { TopBar } from './ui/shell/TopBar';
import { PresenterDrawer } from './ui/shell/PresenterDrawer';
import { NurseApp } from './ui/nurse/NurseApp';
import { ManagementApp } from './ui/console/ManagementApp';
import { HospitalScene } from './ui/scene3d/HospitalScene';
import { ServiceLayerPanel } from './ui/service/ServiceLayerPanel';
import { MapEditor } from './ui/editor/MapEditor';
import { ComparisonView } from './ui/comparison/ComparisonView';

export const App: React.FC = () => {
  const {
    lang,
    urlView,
    activeMainView,
    leftTab,
    leftCollapsed,
    serviceCollapsed,
    recordingMode,
    setLeftTab,
    toggleLeftCollapsed,
    toggleServiceCollapsed,
  } = useSimStore();

  useEffect(() => {
    startSimLoop();
  }, []);

  // Dedicated secondary tab views via URL parameters (?view=nurse, console, 3d, editor)
  if (urlView === 'nurse') {
    return (
      <div className="h-screen w-screen bg-slate-950 overflow-hidden">
        <NurseApp />
      </div>
    );
  }
  if (urlView === 'console') {
    return (
      <div className="h-screen w-screen bg-slate-950 flex flex-col overflow-hidden">
        <TopBar />
        <div className="flex-1 overflow-hidden">
          <ManagementApp />
        </div>
      </div>
    );
  }
  if (urlView === '3d') {
    return (
      <div className="h-screen w-screen bg-slate-950 flex flex-col overflow-hidden">
        {!recordingMode && <TopBar />}
        <div className="flex-1 overflow-hidden">
          <HospitalScene />
        </div>
      </div>
    );
  }

  return (
    <div className={`h-screen w-screen bg-slate-950 text-slate-100 flex flex-col overflow-hidden ${recordingMode ? 'aspect-video mx-auto' : ''}`}>
      <TopBar />
      <PresenterDrawer />

      <main className="flex-1 min-h-0 overflow-hidden relative">
        {activeMainView === 'editor' && <MapEditor />}
        {activeMainView === 'comparison' && <ComparisonView />}

        {/* Main Layout matching 用戶界面参考.png: Left Pane (Tablet App / Management Web App) + Right Split (3D Map top + JindoCloud Service Layer bottom) */}
        {activeMainView === 'live' && (
          <div className="h-full w-full flex overflow-hidden">
            {/* Left Column (Collapsible) */}
            {!recordingMode && (
              <aside
                className={`h-full bg-slate-900 border-r border-slate-800 flex flex-col transition-all duration-200 relative shrink-0 ${
                  leftCollapsed ? 'w-10' : 'w-[38%] min-w-[360px] max-w-[490px]'
                }`}
              >
                <button
                  onClick={toggleLeftCollapsed}
                  className="absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-6 h-12 rounded-full bg-slate-800 border border-slate-700 text-slate-300 hover:text-white flex items-center justify-center shadow"
                  title="Collapse / Expand Left Panel"
                >
                  {leftCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                </button>

                {!leftCollapsed ? (
                  <>
                    {/* Top Switch Tabs matching 用戶界面参考.png: 平板APP | 管理Web App */}
                    <div className="flex items-center bg-slate-950 border-b border-slate-800 px-2 pt-2 gap-1 shrink-0">
                      <button
                        onClick={() => setLeftTab('nurse')}
                        className={`flex-1 py-2 px-3 rounded-t-lg text-xs font-bold flex items-center justify-center gap-1.5 border border-b-0 transition ${
                          leftTab === 'nurse'
                            ? 'bg-slate-900 border-slate-700 text-sky-300'
                            : 'bg-slate-950 border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Smartphone className="w-3.5 h-3.5" />
                        <span>{t(lang, 'left.tab.nurse')}</span>
                      </button>
                      <button
                        onClick={() => setLeftTab('console')}
                        className={`flex-1 py-2 px-3 rounded-t-lg text-xs font-bold flex items-center justify-center gap-1.5 border border-b-0 transition ${
                          leftTab === 'console'
                            ? 'bg-slate-900 border-slate-700 text-sky-300'
                            : 'bg-slate-950 border-transparent text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <LayoutDashboard className="w-3.5 h-3.5" />
                        <span>{t(lang, 'left.tab.console')}</span>
                      </button>
                    </div>

                    <div className="flex-1 min-h-0 overflow-hidden">
                      {leftTab === 'nurse' ? <NurseApp /> : <ManagementApp />}
                    </div>
                  </>
                ) : (
                  <div className="flex-1 flex flex-col items-center pt-4 gap-4">
                    <button onClick={toggleLeftCollapsed} className="text-sky-400 hover:text-sky-300" title={t(lang, 'left.tab.nurse')}>
                      <Smartphone className="w-5 h-5" />
                    </button>
                    <button
                      onClick={() => {
                        setLeftTab('console');
                        toggleLeftCollapsed();
                      }}
                      className="text-slate-400 hover:text-white"
                      title={t(lang, 'left.tab.console')}
                    >
                      <LayoutDashboard className="w-5 h-5" />
                    </button>
                  </div>
                )}
              </aside>
            )}

            {/* Right Column: Top 3D Hospital Model & Map + Bottom JindoCloud Service Layer */}
            <section className="flex-1 h-full flex flex-col min-w-0 overflow-hidden">
              {/* Top: 3D Map */}
              <div className="flex-1 min-h-0 relative">
                <HospitalScene />
              </div>

              {/* Bottom: JindoCloud Service Layer - Live Module Inspector */}
              {!recordingMode && (
                <div
                  className={`shrink-0 transition-all duration-200 relative ${
                    serviceCollapsed ? 'h-9' : 'h-[39%] min-h-[230px] max-h-[360px]'
                  }`}
                >
                  <button
                    onClick={toggleServiceCollapsed}
                    className="absolute right-3 top-2 z-20 p-1 rounded bg-slate-800 border border-slate-700 text-slate-300 hover:text-white"
                    title="Collapse / Expand Service Layer"
                  >
                    {serviceCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                  </button>
                  {serviceCollapsed ? (
                    <div className="h-full bg-slate-900 border-t border-slate-800 px-3 flex items-center text-xs font-bold text-slate-300">
                      {t(lang, 'service.header')}
                    </div>
                  ) : (
                    <ServiceLayerPanel />
                  )}
                </div>
              )}
            </section>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
