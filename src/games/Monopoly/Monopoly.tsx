import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowClockwise,
  ArrowLeft,
  BookOpen,
  Briefcase,
  Check,
  Copy,
  Cube,
  SignOut,
  SlidersHorizontal,
  Square,
  WifiHigh,
} from "@phosphor-icons/react";
import { DEFAULT_GAME_SETTINGS } from "./constants";
import { ActionModal } from "./components/ActionModal";
import { Board } from "./components/Board";
import { CenterConsole } from "./components/CenterConsole";
import { GuideModal } from "./components/GuideModal";
import { LobbyMode, LobbySetup } from "./components/LobbySetup";
import { PlayerPanel } from "./components/PlayerPanel";
import { useMonopoly } from "./hooks/useMonopoly";
import { useOnlineMonopoly } from "./hooks/useOnlineMonopoly";
import { GameSettings } from "./types";

function getActiveCustomRuleBadges(settings: GameSettings): string[] {
  const badges: string[] = [];
  if (settings.startingMoney !== DEFAULT_GAME_SETTINGS.startingMoney) {
    badges.push(
      `Vốn $${settings.startingMoney >= 1000 ? `${settings.startingMoney / 1000}K` : settings.startingMoney}`
    );
  }
  if (settings.goSalary !== DEFAULT_GAME_SETTINGS.goSalary) {
    badges.push(`GO +$${settings.goSalary}`);
  }
  if (settings.doubleGoOnLand) {
    badges.push("GO ×2");
  }
  if (settings.rentMultiplier !== DEFAULT_GAME_SETTINGS.rentMultiplier) {
    badges.push(`Thuê ${settings.rentMultiplier}×`);
  }
  if (settings.jailBail !== DEFAULT_GAME_SETTINGS.jailBail) {
    badges.push(`Bảo lãnh $${settings.jailBail}`);
  }
  if (settings.freeParkingJackpot) {
    badges.push("Jackpot Đỗ Xe");
  }
  if (settings.buildWithoutMonopoly) {
    badges.push("Xây tự do");
  }
  return badges;
}

export default function Monopoly() {
  const [lobbyMode, setLobbyMode] = useState<LobbyMode>("offline");

  const offline = useMonopoly();
  const online = useOnlineMonopoly();

  const isOnlineSession =
    lobbyMode === "online" &&
    (online.status === "playing" || online.status === "disconnected");

  // Select active game session cleanly without cross-contaminating offline localStorage
  const state = isOnlineSession ? online.state : offline.state;
  const currentPlayer = isOnlineSession
    ? online.currentPlayer
    : offline.currentPlayer;
  const winner = isOnlineSession ? online.winner : offline.winner;
  const visualPositions = isOnlineSession
    ? online.visualPositions
    : offline.visualPositions;
  const rollCount = isOnlineSession ? online.rollCount : offline.rollCount;
  const activeCardModal = isOnlineSession
    ? online.activeCardModal
    : offline.activeCardModal;
  const dismissCardModal = isOnlineSession
    ? online.dismissCardModal
    : offline.dismissCardModal;

  const rollDice = isOnlineSession ? online.rollDice : offline.rollDice;
  const buyProperty = isOnlineSession
    ? online.buyProperty
    : offline.buyProperty;
  const skipBuy = isOnlineSession ? online.skipBuy : offline.skipBuy;
  const payJailFine = isOnlineSession
    ? online.payJailFine
    : offline.payJailFine;
  const useJailCard = isOnlineSession
    ? online.useJailCard
    : offline.useJailCard;
  const buildHouse = isOnlineSession ? online.buildHouse : offline.buildHouse;
  const sellHouse = isOnlineSession ? online.sellHouse : offline.sellHouse;
  const mortgageProperty = isOnlineSession
    ? online.mortgageProperty
    : offline.mortgageProperty;
  const unmortgageProperty = isOnlineSession
    ? online.unmortgageProperty
    : offline.unmortgageProperty;
  const endTurn = isOnlineSession ? online.endTurn : offline.endTurn;
  const declareBankruptcy = isOnlineSession
    ? online.declareBankruptcy
    : offline.declareBankruptcy;

  const [selectedTileId, setSelectedTileId] = useState<number | null>(null);
  const [isManageAssetsOpen, setIsManageAssetsOpen] = useState(false);
  const [isFullLogOpen, setIsFullLogOpen] = useState(false);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [copiedHeaderCode, setCopiedHeaderCode] = useState(false);
  const [dismissedJailTurn, setDismissedJailTurn] = useState<number | null>(
    null
  );

  // Desktop defaults to 2.5D tabletop perspective; mobile (<768px) flattens to 2D
  const [prefer3D, setPrefer3D] = useState<boolean>(true);
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== "undefined" ? window.innerWidth >= 768 : true
  );

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 768px)");
    const sync = () => setIsDesktop(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const effective3D = prefer3D && isDesktop;
  const isInBoardView = state.phase !== "LOBBY";

  const canControlCurrentTurn = isOnlineSession
    ? online.canControlCurrentTurn
    : currentPlayer !== null && !currentPlayer.isBot && !currentPlayer.isBankrupt;

  const customRuleBadges = getActiveCustomRuleBadges(state.settings);

  // Automatically show Jail choice modal once per jailed controllable human turn
  const isJailModalOpen =
    canControlCurrentTurn &&
    currentPlayer !== null &&
    currentPlayer.inJail &&
    state.phase === "PRE_ROLL" &&
    dismissedJailTurn !== state.turnNumber;

  // Close asset modal when returning to Lobby or turn leaves this machine
  useEffect(() => {
    if (state.phase === "LOBBY" || !canControlCurrentTurn) {
      setIsManageAssetsOpen(false);
    }
  }, [state.phase, canControlCurrentTurn]);

  // Audited Keyboard Shortcuts:
  // - Space ONLY rolls dice when PRE_ROLL, local player's controllable turn, and NO modal/popover is open
  // - Escape closes overlays cleanly
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.code === "Escape") {
        setSelectedTileId(null);
        setIsManageAssetsOpen(false);
        setIsFullLogOpen(false);
        setIsGuideOpen(false);
        if (isJailModalOpen) {
          setDismissedJailTurn(state.turnNumber);
        }
        return;
      }

      if (e.code === "Space") {
        const hasOpenModal =
          activeCardModal !== null ||
          isManageAssetsOpen ||
          isJailModalOpen ||
          isFullLogOpen ||
          isGuideOpen ||
          online.hostDisconnectedReason !== null ||
          selectedTileId !== null ||
          (state.phase === "ACTION_REQUIRED" && state.pendingAction !== null);

        if (
          !e.repeat &&
          canControlCurrentTurn &&
          state.phase === "PRE_ROLL" &&
          !hasOpenModal &&
          (!state.hasRolledThisTurn || state.canRollAgain)
        ) {
          e.preventDefault();
          rollDice();
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeCardModal,
    canControlCurrentTurn,
    isManageAssetsOpen,
    isJailModalOpen,
    isFullLogOpen,
    isGuideOpen,
    online.hostDisconnectedReason,
    selectedTileId,
    state.phase,
    state.pendingAction,
    state.hasRolledThisTurn,
    state.canRollAgain,
    state.turnNumber,
    rollDice,
  ]);

  const handleExitToLobby = () => {
    setSelectedTileId(null);
    setIsManageAssetsOpen(false);
    setIsFullLogOpen(false);
    setDismissedJailTurn(null);
    if (lobbyMode === "online") {
      online.leaveRoom();
    } else {
      offline.resetGame();
    }
  };

  const handleCopyHeaderRoomCode = async () => {
    if (!online.roomCode) return;
    try {
      await navigator.clipboard.writeText(online.roomCode);
      setCopiedHeaderCode(true);
      window.setTimeout(() => setCopiedHeaderCode(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div
      className="min-h-[100dvh] bg-[#12141a] text-zinc-50 font-sans flex flex-col p-3 sm:p-5 lg:p-6 select-none relative overflow-x-hidden"
      style={{
        backgroundImage:
          "radial-gradient(ellipse 75% 65% at 50% 45%, rgba(244, 240, 230, 0.085) 0%, rgba(18, 20, 26, 0) 70%)",
      }}
    >
      {/* FLOATING TABLETOP HEADER */}
      <header className="max-w-[1380px] mx-auto w-full flex items-center justify-between gap-2 sm:gap-3 mb-3 sm:mb-4 pb-3 border-b border-white/10 z-20">
        <Link
          to="/"
          className="flex items-center gap-2 px-3 py-2 bg-[#1a1d26] hover:bg-[#232734] border border-white/10 rounded-xl text-zinc-300 hover:text-white text-xs sm:text-sm font-medium transition-colors shrink-0"
        >
          <ArrowLeft size={15} weight="bold" />
          <span>Home</span>
        </Link>

        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-base sm:text-xl font-bold tracking-tight text-[#f4f0e6] shrink-0">
            CỜ TỶ PHÚ
          </h1>
          <span className="hidden sm:inline-block text-[10px] font-mono font-semibold uppercase tracking-[0.16em] px-2 py-0.5 bg-[#f4f0e6]/10 text-[#d49e1c] border border-[#d49e1c]/30 rounded-md shrink-0">
            {isOnlineSession ? "ONLINE" : "TABLETOP"}
          </span>

          {/* Online Room Info Badge (Click to copy Room Code) */}
          {isOnlineSession && online.roomCode && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleCopyHeaderRoomCode}
              title="Bấm để sao chép mã phòng"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1e2d24] hover:bg-[#273c30] border border-emerald-500/35 text-[#f4f0e6] text-[10.5px] font-mono font-bold transition-colors shrink-0"
            >
              <WifiHigh
                size={12}
                weight="bold"
                className="text-emerald-400 shrink-0"
              />
              <span>{online.roomCode}</span>
              <span className="hidden sm:inline text-zinc-400">·</span>
              <span className="hidden sm:inline text-[#d49e1c]">
                {online.role === "host" ? "Host" : "Client"}
              </span>
              <span className="hidden md:inline text-zinc-400">
                ({online.connectedCount}/{online.slots.length})
              </span>
              {copiedHeaderCode ? (
                <Check size={12} weight="bold" className="text-emerald-400" />
              ) : (
                <Copy size={11} className="text-zinc-400" />
              )}
            </button>
          )}

          {/* Active Custom House Rules Badge */}
          {isInBoardView && customRuleBadges.length > 0 && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setIsGuideOpen(true)}
              title={`Luật bàn này: ${customRuleBadges.join(" · ")}`}
              className="hidden xl:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#d49e1c]/15 hover:bg-[#d49e1c]/25 border border-[#d49e1c]/40 text-[#f3ca63] text-[10.5px] font-mono font-bold transition-colors truncate max-w-[240px]"
            >
              <SlidersHorizontal size={12} weight="bold" className="shrink-0" />
              <span className="truncate">
                {customRuleBadges.slice(0, 2).join(" · ")}
                {customRuleBadges.length > 2
                  ? ` +${customRuleBadges.length - 2}`
                  : ""}
              </span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Guide Button (always accessible) */}
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setIsGuideOpen(true)}
            title="Hướng dẫn luật chơi"
            className="flex items-center gap-1.5 px-3 py-2 bg-[#1a1d26] hover:bg-[#232734] border border-white/10 rounded-xl text-zinc-200 hover:text-white text-xs font-semibold transition-colors"
          >
            <BookOpen size={15} weight="bold" className="text-[#d49e1c]" />
            <span className="hidden sm:inline">Hướng dẫn</span>
          </button>

          {/* 2.5D / 2D Perspective Toggle (Desktop) */}
          {isInBoardView && isDesktop && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setPrefer3D((prev) => !prev)}
              title={
                prefer3D
                  ? "Chuyển sang góc nhìn 2D phẳng"
                  : "Chuyển sang góc nhìn 2.5D nghiêng"
              }
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-colors ${
                prefer3D
                  ? "bg-[#f4f0e6] text-[#1c1917] border-[#cfc6b4]"
                  : "bg-[#1a1d26] hover:bg-[#232734] text-zinc-200 border-white/10"
              }`}
            >
              {prefer3D ? (
                <>
                  <Cube size={15} weight="fill" />
                  <span>2.5D Nghiêng</span>
                </>
              ) : (
                <>
                  <Square size={15} weight="bold" />
                  <span>2D Phẳng</span>
                </>
              )}
            </button>
          )}

          {isInBoardView && canControlCurrentTurn && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => setIsManageAssetsOpen(true)}
              className="hidden sm:flex items-center gap-1.5 px-3 py-2 bg-[#1a1d26] hover:bg-[#232734] border border-white/10 rounded-xl text-zinc-200 text-xs font-semibold transition-colors"
            >
              <Briefcase size={15} weight="bold" />
              <span>Tài sản</span>
            </button>
          )}

          {isInBoardView && (
            <button
              type="button"
              onMouseDown={(e) => e.preventDefault()}
              onClick={handleExitToLobby}
              title={
                isOnlineSession ? "Rời phòng Online" : "Về màn hình thiết lập"
              }
              className="flex items-center gap-1.5 px-3 py-2 bg-[#1a1d26] hover:bg-[#232734] border border-white/10 rounded-xl text-zinc-300 hover:text-white text-xs font-semibold transition-colors"
            >
              {isOnlineSession ? (
                <>
                  <SignOut size={15} weight="bold" />
                  <span className="hidden sm:inline">Rời phòng</span>
                </>
              ) : (
                <>
                  <ArrowClockwise size={15} weight="bold" />
                  <span className="hidden sm:inline">Ván mới</span>
                </>
              )}
            </button>
          )}
        </div>
      </header>

      {/* MAIN CONTENT */}
      {!isInBoardView ? (
        <main className="flex-1 flex items-center justify-center w-full z-10">
          <LobbySetup
            mode={lobbyMode}
            onModeChange={setLobbyMode}
            savedGameSummary={offline.savedGameSummary}
            onStartOfflineGame={offline.startGame}
            onResumeSavedGame={offline.resumeSavedGame}
            onDiscardSavedGame={offline.discardSavedGame}
            online={online}
          />
        </main>
      ) : (
        <main className="max-w-[1380px] mx-auto w-full flex-1 grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_320px] gap-4 lg:gap-6 items-start z-10">
          {/* LEFT: 2.5D TACTILE TABLETOP BOARD */}
          <div className="w-full flex items-center justify-center">
            <Board
              state={state}
              currentPlayer={currentPlayer}
              visualPositions={visualPositions}
              is3D={effective3D}
              selectedTileId={selectedTileId}
              onSelectTile={setSelectedTileId}
              centerContent={
                <CenterConsole
                  state={state}
                  currentPlayer={currentPlayer}
                  rollCount={rollCount}
                  canControlTurn={canControlCurrentTurn}
                  isOnlineMode={isOnlineSession}
                  onRollDice={rollDice}
                  onEndTurn={endTurn}
                  onPayJailFine={payJailFine}
                  onUseJailCard={useJailCard}
                  onOpenManageAssets={() => setIsManageAssetsOpen(true)}
                  onOpenFullLog={() => setIsFullLogOpen(true)}
                  onDeclareBankruptcy={declareBankruptcy}
                />
              }
            />
          </div>

          {/* RIGHT: FLOATING GAME HUD */}
          <aside className="w-full flex flex-col gap-3.5">
            <PlayerPanel
              state={state}
              currentPlayer={currentPlayer}
              onSelectTile={(tileId) => setSelectedTileId(tileId)}
              onlineSlots={isOnlineSession ? online.slots : undefined}
              localPlayerId={isOnlineSession ? online.localPlayerId : null}
              isOnlineHost={isOnlineSession && online.role === "host"}
              onConvertPlayerToBot={
                isOnlineSession && online.role === "host"
                  ? online.convertPlayerToBot
                  : undefined
              }
            />

            {/* Compact Tabletop Tip Pill */}
            <div className="rounded-2xl bg-[#171a22]/85 border border-white/10 p-3.5 text-xs text-zinc-400 flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span>Tung xúc xắc (tới lượt bạn)</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-[10px] text-[#f4f0e6]">
                  Space
                </kbd>
              </div>
              <div className="flex items-center justify-between">
                <span>Đóng hộp thoại / sổ đỏ</span>
                <kbd className="px-1.5 py-0.5 rounded bg-white/10 border border-white/15 font-mono text-[10px] text-[#f4f0e6]">
                  Esc
                </kbd>
              </div>
              <p className="text-[11px] text-zinc-500 pt-1.5 mt-0.5 border-t border-white/5 leading-relaxed">
                {isOnlineSession
                  ? "Chế độ Online Host-Authority. Bạn vẫn có thể bấm vào bất kỳ ô nào để xem Sổ Đỏ kể cả khi chờ lượt."
                  : "Chạm vào bất kỳ ô nào trên bàn cờ để xem Sổ Đỏ chi tiết. Tiến độ Offline được lưu tự động."}
              </p>
            </div>
          </aside>
        </main>
      )}

      {/* MODALS */}
      <ActionModal
        state={state}
        currentPlayer={currentPlayer}
        winner={winner}
        activeCardModal={activeCardModal}
        isManageAssetsOpen={isManageAssetsOpen}
        isJailModalOpen={isJailModalOpen}
        isFullLogOpen={isFullLogOpen}
        canControlTurn={canControlCurrentTurn}
        isOnlineMode={isOnlineSession}
        hostDisconnectedReason={
          lobbyMode === "online" ? online.hostDisconnectedReason : null
        }
        onDismissCard={dismissCardModal}
        onCloseManageAssets={() => setIsManageAssetsOpen(false)}
        onCloseJailModal={() => setDismissedJailTurn(state.turnNumber)}
        onCloseFullLog={() => setIsFullLogOpen(false)}
        onBuyProperty={buyProperty}
        onSkipBuy={skipBuy}
        onPayJailFine={payJailFine}
        onUseJailCard={useJailCard}
        onRollFromJail={rollDice}
        onBuildHouse={buildHouse}
        onSellHouse={sellHouse}
        onMortgageProperty={mortgageProperty}
        onUnmortgageProperty={unmortgageProperty}
        onDeclareBankruptcy={declareBankruptcy}
        onResetGame={handleExitToLobby}
      />

      {/* GUIDE MODAL */}
      <GuideModal
        isOpen={isGuideOpen}
        onClose={() => setIsGuideOpen(false)}
        settings={state.settings}
        activeRuleBadges={isInBoardView ? customRuleBadges : []}
      />
    </div>
  );
}
