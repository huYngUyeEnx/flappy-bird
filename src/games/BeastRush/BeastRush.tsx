import HudOverlay from "./components/HudOverlay";
import TitleAndResultOverlay from "./components/TitleAndResultOverlay";
import { useBeastRush } from "./hooks/useBeastRush";

export default function BeastRush() {
  const {
    containerRef,
    hud,
    settings,
    banner,
    beastThumbnails,
    loadingBeastSlots,
    startRace,
    returnToTitle,
    selectBeast,
    rotateTitleOrbit,
    updateQuality,
    toggleMute,
    triggerSkill1,
    triggerUltimate,
  } = useBeastRush();

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#0a1626] select-none">
      {/* Pure Three.js WebGL Viewport */}
      <div ref={containerRef} className="h-full w-full cursor-crosshair" />

      {/* In-Race Frosted-Glass HUD */}
      <HudOverlay
        hud={hud}
        muted={settings.muted}
        banner={banner}
        onToggleMute={toggleMute}
        onReturnToTitle={returnToTitle}
        onTriggerSkill1={triggerSkill1}
        onTriggerUltimate={triggerUltimate}
      />

      {/* Start Screen & Finish Standings Overlay */}
      <TitleAndResultOverlay
        hud={hud}
        settings={settings}
        beastThumbnails={beastThumbnails}
        loadingBeastSlots={loadingBeastSlots}
        onStartRace={startRace}
        onReturnToTitle={returnToTitle}
        onSelectBeast={selectBeast}
        onRotateTitleOrbit={rotateTitleOrbit}
        onSelectQuality={updateQuality}
        onToggleMute={toggleMute}
      />
    </div>
  );
}
