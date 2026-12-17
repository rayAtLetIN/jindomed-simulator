import React, { useEffect } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Smartphone,
  LayoutDashboard,
  Home,
  Box,
  Bot,
  Cpu,
  Layers,
  Map as MapIcon,
} from 'lucide-react';
import { startSimLoop, useSimStore, type PagedTab } from './store/simStore';
import { t } from './i18n';
import { TopBar } from './ui/shell/TopBar';
import { PresenterDrawer } from './ui/shell/PresenterDrawer';
import { NurseApp } from './ui/nurse/NurseApp';
import { ManagementApp } from './ui/console/ManagementApp';
import { HospitalScene } from './ui/scene3d/HospitalScene';
import { ServiceLayerPanel } from './ui/service/ServiceLayerPanel';
import { MapEditor } from './ui/editor/MapEditor';
import { ComparisonView } from './ui/comparison/ComparisonView';
import { PagedOverview } from './ui/paged/PagedOverview';
import { PagedMapView } from './ui/paged/PagedMapView';
import { PagedFleetView } from './ui/paged/PagedFleetView';
import { NewOrderModal } from './ui/paged/NewOrderModal';

export const App: React.FC = () => {
  const {
    snapshot,
    lang,
    urlView,
    layoutMode,
    pagedTab,
    activeMainView,
    leftTab,
    leftCollapsed,
    serviceCollapsed,
    recordingMode,
    setPagedTab,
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
      <div className="h-screen w-screen bg-jm-bg overflow-hidden">
        <NurseApp />
      </div>
    );
  }
  if (urlView === 'console') {
    return (
      <div className="h-screen w-screen bg-jm-bg flex flex-col overflow-hidden">
        <TopBar />
        <div className="flex-1 overflow-hidden">
          <ManagementApp />
        </div>
      </div>
    );
  }
  if (urlView === '3d') {
    return (
      <div className="h-screen w-screen bg-jm-bg flex flex-col overflow-hidden">
        {!recordingMode && <TopBar />}
        <div className="flex-1 overflow-hidden">
          <HospitalScene />
        </div>
      </div>
    );
  }

  const railItems: { id: PagedTab; icon: React.ElementType; key: string }[] = [
    { id: 'overview', icon: Home, key: 'rail.overview' },
    { id: 'map', icon: Box, key: 'rail.map' },
    { id: 'fleet', icon: Bot, key: 'rail.fleet' },
    { id: 'service', icon: Cpu, key: 'rail.service' },
    { id: 'comparison', icon: Layers, key: 'rail.comparison' },
    { id: 'editor', icon: MapIcon, key: 'rail.editor' },
  ];

  return (
    <div
      className={`h-screen w-screen bg-gradient-to-br from-jm-bg to-jm-bg2 text-jm-text flex flex-col overflow-hidden ${
        recordingMode ? 'aspect-video mx-auto' : ''
      }`}
    >
      <TopBar />
      <PresenterDrawer />
      <NewOrderModal />

      <main className="flex-1 min-h-0 overflow-hidden relative">
        {/* ================= PAGED (MULTI-PAGE CLEAN MODE) ================= */}
        {layoutMode === 'paged' && (
          <div className="h-full w-full flex overflow-hidden">
            {/* Slim Floating Left Navigation Rail (inspired by Hospital Flow) */}
            {!recordingMode && (
              <aside className="w-[92px] shrink-0 p-2.5 flex flex-col items-center justify-between">
                <div className="w-full h-full jm-glass rounded-3xl py-3 px-1.5 flex flex-col items-center justify-between">
                  <div className="w-full space-y-1.5">
                    {railItems.map(({ id, icon: Icon, key }) => {
                      const active = pagedTab === id;
                      return (
                        <button
                          key={id}
                          onClick={() => setPagedTab(id)}
                          className={`w-full py-2.5 px-1 rounded-2xl flex flex-col items-center justify-center gap-1 transition ${
                            active
                              ? 'bg-jindo-navy text-white shadow-md'
                              : 'text-jm-textMuted hover:bg-jm-accentSoft hover:text-jm-text'
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                          <span className="text-[10.5px] font-bold leading-tight text-center">{t(lang, key)}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="text-[11px] font-mono font-bold text-jm-textMuted pt-2 border-t border-jm-border w-full text-center">
                    {snapshot.clockStr.slice(0, 5)}
                  </div>
                </div>
              </aside>
            )}

            <section className="flex-1 min-w-0 h-full overflow-hidden">
              {pagedTab === 'overview' && <PagedOverview />}
              {pagedTab === 'map' && <PagedMapView />}
              {pagedTab === 'fleet' && <PagedFleetView />}
              {pagedTab === 'service' && (
                <div className="h-full p-4">
                  <div className="h-full jm-card rounded-3xl overflow-hidden">
                    <ServiceLayerPanel />
                  </div>
                </div>
              )}
              {pagedTab === 'comparison' && <ComparisonView />}
              {pagedTab === 'editor' && <MapEditor />}
            </section>
          </div>
        )}

        {/* ================= ALL-IN-ONE (UNIFIED COMMAND CENTER) ================= */}
        {layoutMode === 'allinone' && (
          <>
            {activeMainView === 'editor' && <MapEditor />}
            {activeMainView === 'comparison' && <ComparisonView />}

            {activeMainView === 'live' && (
              <div className="h-full w-full flex overflow-hidden">
                {/* Left Column (Collapsible) */}
                {!recordingMode && (
                  <aside
                    className={`h-full bg-jm-card border-r border-jm-border flex flex-col transition-all duration-200 relative shrink-0 ${
                      leftCollapsed ? 'w-11' : 'w-[38%] min-w-[360px] max-w-[490px]'
                    }`}
                  >
                    <button
                      onClick={toggleLeftCollapsed}
                      className="absolute -right-3 top-1/2 -translate-y-1/2 z-20 w-6 h-12 rounded-full jm-card text-jm-textMuted hover:text-jm-text flex items-center justify-center shadow"
                      title={t(lang, 'app.toggleLeftPanel')}
                    >
                      {leftCollapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
                    </button>

                    {!leftCollapsed ? (
                      <>
                        <div className="flex items-center bg-jm-cardMuted border-b border-jm-border px-2 pt-2 gap-1 shrink-0">
                          <button
                            onClick={() => setLeftTab('nurse')}
                            className={`flex-1 py-2 px-3 rounded-t-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-b-0 transition ${
                              leftTab === 'nurse'
                                ? 'bg-jm-card border-jm-border text-jindo-blue'
                                : 'bg-transparent border-transparent text-jm-textMuted hover:text-jm-text'
                            }`}
                          >
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>{t(lang, 'left.tab.nurse')}</span>
                          </button>
                          <button
                            onClick={() => setLeftTab('console')}
                            className={`flex-1 py-2 px-3 rounded-t-xl text-xs font-bold flex items-center justify-center gap-1.5 border border-b-0 transition ${
                              leftTab === 'console'
                                ? 'bg-jm-card border-jm-border text-jindo-blue'
                                : 'bg-transparent border-transparent text-jm-textMuted hover:text-jm-text'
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
                        <button onClick={toggleLeftCollapsed} className="text-jindo-blue" title={t(lang, 'left.tab.nurse')}>
                          <Smartphone className="w-5 h-5" />
                        </button>
                        <button
                          onClick={() => {
                            setLeftTab('console');
                            toggleLeftCollapsed();
                          }}
                          className="text-jm-textMuted hover:text-jm-text"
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
                  <div className="flex-1 min-h-0 relative">
                    <HospitalScene />
                  </div>

                  {!recordingMode && (
                    <div
                      className={`shrink-0 transition-all duration-200 relative ${
                        serviceCollapsed ? 'h-10' : 'h-[39%] min-h-[235px] max-h-[360px]'
                      }`}
                    >
                      <button
                        onClick={toggleServiceCollapsed}
                        className="absolute right-3 top-2 z-20 p-1 rounded-lg bg-jm-pill border border-jm-border text-jm-textMuted hover:text-jm-text"
                        title={t(lang, 'app.toggleServiceLayer')}
                      >
                        {serviceCollapsed ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                      </button>
                      {serviceCollapsed ? (
                        <div className="h-full bg-jm-card border-t border-jm-border px-3 flex items-center text-xs font-bold text-jm-textSub">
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
          </>
        )}
      </main>
    </div>
  );
};

export default App;
