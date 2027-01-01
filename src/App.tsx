import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Check, History, LogIn, LogOut, Music, Pencil, Play, UserPlus, Users, Volume2, VolumeX } from 'lucide-react';
import { BobbleheadAvatar } from './components/BobbleheadAvatar';
import { CharactersModal } from './components/CharactersModal';
import { LoginScreen } from './components/LoginScreen';
import { MatchArena } from './components/MatchArena';
import { PastMatchesModal } from './components/PastMatchesModal';
import { PlayerModal } from './components/PlayerModal';
import { SoundStudioModal } from './components/SoundStudioModal';
import { VictoryScreen } from './components/VictoryScreen';
import { auth, signOutFirebase } from './firebase';
import strikerLogoImg from './assets/images/striker_khan_crest_board_v4_1797426239271.jpg';
import type {
  BoardEntry,
  CustomSoundMeta,
  DraftTeamSetup,
  MatchRecord,
  Player,
  SoundPrefs,
  TeamId,
} from './types/game';
import { DEFAULT_CHARACTERS, isDefaultCharacterId } from './utils/defaultCharacters';
import {
  CUSTOM_TEAM_NAME_VALUE,
  DEFAULT_TEAM_NAMES,
  isPresetTeamName,
  resolveDraftTeamName,
  TEAM_NAME_PRESETS,
} from './utils/teamNames';
import { soundEngine } from './utils/soundEngine';
import {
  claimLegacyLocalSoundsForUser,
  clearDefaultCharacterHiddenLocal,
  getAllCustomSounds,
  loadDeletedCloudIds,
  loadDraftSetup,
  loadMatches,
  loadPlayers,
  loadSoundPrefs,
  markDefaultCharacterHiddenLocal,
  readAndClearLegacyLocalData,
  saveDeletedCloudIds,
  saveDraftSetup,
  saveMatches,
  savePlayers,
  saveSoundPrefs,
  setActiveStorageUser,
  setGuestStorageMode,
  syncCloudDefaultSounds,
} from './utils/storage';
import {
  clearUserDefaultCharacterOverrides,
  deleteUserMatchFromCloud,
  deleteUserPlayerFromCloud,
  ensureUserRootDocument,
  fetchUserCloudOverrides,
  fetchUserMatches,
  fetchUserPlayers,
  fetchUserSettings,
  saveUserMatchToCloud,
  saveUserPlayerToCloud,
  saveUserSettingsToCloud,
  upsertUserCloudOverride,
} from './utils/userCloudData';

type ScreenState = 'SETUP' | 'MATCH' | 'VICTORY';

const DEFAULT_DRAFT: DraftTeamSetup = {
  lal: [null, null],
  neela: [null, null],
  teamNames: { ...DEFAULT_TEAM_NAMES },
  targetScore: 25,
};

const DEFAULT_SOUND_PREFS: SoundPrefs = {
  muted: false,
  playBuiltInFallback: true,
  volume: 0.9,
};

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [guestMode, setGuestMode] = useState(false);
  const [cloudHydrated, setCloudHydrated] = useState(false);
  const hydratedUidRef = useRef<string | null>(null);
  const settingsSyncTimerRef = useRef<number | null>(null);

  const [screen, setScreen] = useState<ScreenState>('SETUP');
  const [players, setPlayers] = useState<Player[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [draft, setDraft] = useState<DraftTeamSetup>(() => loadDraftSetup(null));
  const [soundPrefs, setSoundPrefs] = useState<SoundPrefs>(() => loadSoundPrefs(null));
  const [customSounds, setCustomSounds] = useState<CustomSoundMeta[]>([]);

  // Active match state
  const [boards, setBoards] = useState<BoardEntry[]>([]);
  const [winner, setWinner] = useState<TeamId | null>(null);
  const [customTargetInput, setCustomTargetInput] = useState<string>('');
  const victoryTimerRef = useRef<number | null>(null);
  const matchFinishedRef = useRef(false);
  const pendingWinningMatchIdRef = useRef<string | null>(null);

  const clearPendingVictory = useCallback(() => {
    if (victoryTimerRef.current !== null) {
      window.clearTimeout(victoryTimerRef.current);
      victoryTimerRef.current = null;
    }
    matchFinishedRef.current = false;
  }, []);

  useEffect(() => {
    return () => {
      if (victoryTimerRef.current !== null) {
        window.clearTimeout(victoryTimerRef.current);
      }
    };
  }, []);

  // Modals state
  const [playerModalOpen, setPlayerModalOpen] = useState(false);
  const [playerModalTeam, setPlayerModalTeam] = useState<TeamId>('lal');
  const [playerModalSlot, setPlayerModalSlot] = useState<{ team: TeamId; index: 0 | 1 } | null>(null);
  const [editingPlayer, setEditingPlayer] = useState<Player | null>(null);
  const [charactersModalOpen, setCharactersModalOpen] = useState(false);
  const [pastModalOpen, setPastModalOpen] = useState(false);
  const [soundModalOpen, setSoundModalOpen] = useState(false);

  // Inline team rename state
  const [editingTeamName, setEditingTeamName] = useState<TeamId | null>(null);
  const [teamNameDraft, setTeamNameDraft] = useState('');

  const handleRenameTeam = useCallback((teamId: TeamId, rawName: string) => {
    const trimmed = rawName.replace(/^team\s+/i, '').trim();
    const fallback = DEFAULT_TEAM_NAMES[teamId];
    setDraft((prev) => ({
      ...prev,
      teamNames: {
        ...prev.teamNames,
        [teamId]: trimmed || fallback,
      },
    }));
  }, []);

  const refreshCustomSounds = useCallback(async () => {
    const list = await getAllCustomSounds();
    setCustomSounds(list);
  }, []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      if (user && user.emailVerified) {
        setGuestMode(false);
        setGuestStorageMode(false);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady) return;

    if (!authUser || !authUser.emailVerified) {
      if (guestMode) {
        if (hydratedUidRef.current === '__guest__') {
          return;
        }
        let cancelled = false;
        hydratedUidRef.current = '__guest__';
        soundEngine.stopAllAudio();
        setCloudHydrated(false);
        setGuestStorageMode(true);
        setPlayers([...DEFAULT_CHARACTERS]);
        setMatches([]);
        setDraft(DEFAULT_DRAFT);
        setCustomTargetInput('');
        setSoundPrefs(DEFAULT_SOUND_PREFS);
        soundEngine.setPrefs(DEFAULT_SOUND_PREFS);
        setBoards([]);
        setWinner(null);
        setCustomSounds([]);
        setScreen('SETUP');

        void (async () => {
          try {
            await syncCloudDefaultSounds({ force: true, guest: true });
          } catch (err) {
            console.warn('Guest default sound sync warning:', err);
          } finally {
            if (!cancelled) {
              await refreshCustomSounds();
              setCloudHydrated(true);
            }
          }
        })();

        return () => {
          cancelled = true;
        };
      }

      soundEngine.stopAllAudio();
      setGuestStorageMode(false);
      setActiveStorageUser(null);
      hydratedUidRef.current = null;
      setCloudHydrated(false);
      setPlayers([]);
      setMatches([]);
      setBoards([]);
      setWinner(null);
      setCustomSounds([]);
      setScreen('SETUP');
      return;
    }

    if (hydratedUidRef.current === authUser.uid) {
      return;
    }

    setGuestStorageMode(false);

    let cancelled = false;
    const uid = authUser.uid;
    hydratedUidRef.current = uid;
    setCloudHydrated(false);
    setActiveStorageUser(uid);

    // Immediately show UID-scoped local cache + non-hidden default characters while cloud fetch completes
    const cachedPlayers = loadPlayers(uid);
    const localDeletedIds = loadDeletedCloudIds(uid);
    const initialPlayerMap = new Map<string, Player>();
    for (const p of cachedPlayers) initialPlayerMap.set(p.id, p);
    for (const dc of DEFAULT_CHARACTERS) {
      if (!initialPlayerMap.has(dc.id) && !localDeletedIds.has(dc.id)) {
        initialPlayerMap.set(dc.id, dc);
      }
    }
    const initialPlayers = Array.from(initialPlayerMap.values()).sort(
      (a, b) => a.createdAt - b.createdAt
    );
    const cachedMatches = loadMatches(uid);
    const cachedDraft = loadDraftSetup(uid);
    const cachedPrefs = loadSoundPrefs(uid);
    setPlayers(initialPlayers);
    setMatches(cachedMatches);
    setDraft(cachedDraft);
    setSoundPrefs(cachedPrefs);
    soundEngine.setPrefs(cachedPrefs);
    setCustomTargetInput(
      cachedDraft.targetScore !== 24 && cachedDraft.targetScore !== 25
        ? String(cachedDraft.targetScore)
        : ''
    );

    void (async () => {
      try {
        await claimLegacyLocalSoundsForUser(authUser);
        const legacy = readAndClearLegacyLocalData();

        await ensureUserRootDocument(authUser);
        const [cloudPlayers, cloudMatches, cloudSettings, remoteOverrides] = await Promise.all([
          fetchUserPlayers(uid),
          fetchUserMatches(uid),
          fetchUserSettings(uid),
          fetchUserCloudOverrides(uid).catch(() => []),
        ]);

        // Resolve hidden default characters across local cache, legacy, and cloud overrides
        const nextDeletedIds = loadDeletedCloudIds(uid);
        const hiddenCharIds = new Set<string>();
        for (const id of nextDeletedIds) {
          if (isDefaultCharacterId(id)) hiddenCharIds.add(id);
        }
        for (const id of legacy.deletedCloudIds) {
          if (isDefaultCharacterId(id)) hiddenCharIds.add(id);
        }
        for (const ov of remoteOverrides) {
          if (isDefaultCharacterId(ov.cloudId)) {
            if (ov.hidden) {
              hiddenCharIds.add(ov.cloudId);
              nextDeletedIds.add(ov.cloudId);
            } else {
              hiddenCharIds.delete(ov.cloudId);
              nextDeletedIds.delete(ov.cloudId);
            }
          }
        }
        saveDeletedCloudIds(nextDeletedIds, uid);

        // Merge players (legacy + local + cloud + non-hidden default characters)
        const playerMap = new Map<string, Player>();
        for (const p of legacy.players) playerMap.set(p.id, p);
        for (const p of cachedPlayers) playerMap.set(p.id, p);
        const cloudPlayerIds = new Set(cloudPlayers.map((p) => p.id));
        for (const p of cloudPlayers) playerMap.set(p.id, p);
        for (const hiddenId of hiddenCharIds) {
          if (!cloudPlayerIds.has(hiddenId)) {
            playerMap.delete(hiddenId);
          }
        }
        for (const dc of DEFAULT_CHARACTERS) {
          if (!playerMap.has(dc.id) && !hiddenCharIds.has(dc.id)) {
            playerMap.set(dc.id, dc);
          }
        }
        const mergedPlayers = Array.from(playerMap.values()).sort(
          (a, b) => a.createdAt - b.createdAt
        );
        for (const p of mergedPlayers) {
          if (!cloudPlayerIds.has(p.id)) {
            await saveUserPlayerToCloud(authUser, p).catch((err) => {
              console.warn('Initial player cloud sync deferred:', err);
            });
          }
        }

        // Merge matches (cloud + local + legacy)
        const matchMap = new Map<string, MatchRecord>();
        for (const m of legacy.matches) matchMap.set(m.id, m);
        for (const m of cachedMatches) matchMap.set(m.id, m);
        const cloudMatchIds = new Set(cloudMatches.map((m) => m.id));
        for (const m of cloudMatches) matchMap.set(m.id, m);
        const mergedMatches = Array.from(matchMap.values()).sort((a, b) =>
          b.dateIso.localeCompare(a.dateIso)
        );
        for (const m of mergedMatches) {
          if (!cloudMatchIds.has(m.id) && m.boards.length > 0) {
            await saveUserMatchToCloud(authUser, m);
          }
        }

        // Resolve settings (prefer cloud settings if present; otherwise migrate local/legacy)
        const rawDraft = cloudSettings?.draft ?? legacy.draft ?? cachedDraft;
        const finalDraft: DraftTeamSetup = {
          ...rawDraft,
          teamNames: {
            lal: resolveDraftTeamName(rawDraft.teamNames?.lal, 'lal'),
            neela: resolveDraftTeamName(rawDraft.teamNames?.neela, 'neela'),
          },
        };
        const finalPrefs = cloudSettings?.soundPrefs ?? legacy.soundPrefs ?? cachedPrefs;
        if (!cloudSettings) {
          await saveUserSettingsToCloud(authUser, finalDraft, finalPrefs);
        }

        // Push any legacy cloud default overrides
        for (const hiddenCloudId of legacy.deletedCloudIds) {
          await upsertUserCloudOverride(authUser, hiddenCloudId, {
            hidden: true,
            customName: '',
            customCategory: '',
          });
        }
        for (const [cloudId, ov] of Object.entries(legacy.cloudOverrides)) {
          await upsertUserCloudOverride(authUser, cloudId, {
            hidden: legacy.deletedCloudIds.includes(cloudId),
            customName: ov.name || '',
            customCategory: ov.category || '',
          });
        }

        await refreshCustomSounds();
        await syncCloudDefaultSounds({ user: authUser });

        if (cancelled) return;
        setPlayers(mergedPlayers);
        savePlayers(mergedPlayers, uid);
        setMatches(mergedMatches);
        saveMatches(mergedMatches, uid);
        setDraft(finalDraft);
        saveDraftSetup(finalDraft, uid);
        setSoundPrefs(finalPrefs);
        saveSoundPrefs(finalPrefs, uid);
        soundEngine.setPrefs(finalPrefs);
        setCustomTargetInput(
          finalDraft.targetScore !== 24 && finalDraft.targetScore !== 25
            ? String(finalDraft.targetScore)
            : ''
        );
        await refreshCustomSounds();
        if (!cancelled) {
          setCloudHydrated(true);
        }
      } catch (err) {
        console.warn('Cloud hydration warning:', err);
        await refreshCustomSounds();
        if (!cancelled) {
          setCloudHydrated(true);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authReady, authUser, guestMode, refreshCustomSounds]);

  useEffect(() => {
    soundEngine.setPrefs(soundPrefs);
  }, [soundPrefs]);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !cloudHydrated) return;
    savePlayers(players, authUser.uid);
  }, [players, authUser, cloudHydrated]);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !cloudHydrated) return;
    saveDraftSetup(draft, authUser.uid);
  }, [draft, authUser, cloudHydrated]);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !cloudHydrated) return;
    saveMatches(matches, authUser.uid);
  }, [matches, authUser, cloudHydrated]);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !cloudHydrated) return;
    if (settingsSyncTimerRef.current !== null) {
      window.clearTimeout(settingsSyncTimerRef.current);
    }
    settingsSyncTimerRef.current = window.setTimeout(() => {
      void saveUserSettingsToCloud(authUser, draft, soundPrefs).catch((err) => {
        console.warn('Settings cloud sync deferred:', err);
      });
    }, 1000);
    return () => {
      if (settingsSyncTimerRef.current !== null) {
        window.clearTimeout(settingsSyncTimerRef.current);
      }
    };
  }, [draft, soundPrefs, authUser, cloudHydrated]);

  useEffect(() => {
    if (!authUser || !authUser.emailVerified || !cloudHydrated) return;
    const handleOnline = () => {
      void saveUserSettingsToCloud(authUser, draft, soundPrefs).catch((err) => {
        console.warn('Online settings resync deferred:', err);
      });
    };
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, [authUser, cloudHydrated, draft, soundPrefs]);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' });
  }, [screen]);

  const handleUpdateSoundPrefs = (next: SoundPrefs) => {
    soundEngine.setPrefs(next);
    setSoundPrefs(next);
    if (!guestMode && authUser && authUser.emailVerified) {
      saveSoundPrefs(next, authUser.uid);
    }
  };

  const handleExitGuestMode = () => {
    soundEngine.stopAllAudio();
    setGuestStorageMode(false);
    setGuestMode(false);
    hydratedUidRef.current = null;
    setPlayers([]);
    setMatches([]);
    setDraft(DEFAULT_DRAFT);
    setCustomTargetInput('');
    setBoards([]);
    setWinner(null);
    setCustomSounds([]);
    setScreen('SETUP');
  };

  const handleToggleMute = () => {
    handleUpdateSoundPrefs({ ...soundPrefs, muted: !soundPrefs.muted });
  };

  const getPlayerById = useCallback(
    (id: string | null): Player | undefined => {
      if (!id) return undefined;
      return players.find((p) => p.id === id);
    },
    [players]
  );

  const assignedIds = useMemo(() => {
    return [...draft.lal, ...draft.neela].filter((id): id is string => Boolean(id));
  }, [draft]);

  const hasFourDistinctPlayers = useMemo(() => {
    const allSelected =
      Boolean(draft.lal[0]) &&
      Boolean(draft.lal[1]) &&
      Boolean(draft.neela[0]) &&
      Boolean(draft.neela[1]);
    if (!allSelected) return false;
    return new Set(assignedIds).size === 4;
  }, [draft, assignedIds]);

  const openNewPlayerForSlot = (team: TeamId, index: 0 | 1) => {
    setEditingPlayer(null);
    setPlayerModalTeam(team);
    setPlayerModalSlot({ team, index });
    setPlayerModalOpen(true);
  };

  const openEditPlayer = (player: Player, team: TeamId) => {
    setEditingPlayer(player);
    setPlayerModalTeam(team);
    setPlayerModalSlot(null);
    setPlayerModalOpen(true);
  };

  const handleSavePlayer = (saved: Player) => {
    setPlayers((prev) => {
      const exists = prev.some((p) => p.id === saved.id);
      if (exists) {
        return prev.map((p) => (p.id === saved.id ? saved : p));
      }
      return [...prev, saved];
    });
    if (authUser && authUser.emailVerified) {
      void saveUserPlayerToCloud(authUser, saved).catch((err) => {
        console.warn('Player cloud save deferred:', err);
      });
    }

    if (playerModalSlot) {
      setDraft((prev) => {
        const nextTeam: [string | null, string | null] = [...prev[playerModalSlot.team]] as [
          string | null,
          string | null,
        ];
        nextTeam[playerModalSlot.index] = saved.id;
        return { ...prev, [playerModalSlot.team]: nextTeam };
      });
    }

    setPlayerModalOpen(false);
    setEditingPlayer(null);
    setPlayerModalSlot(null);
  };

  const handleDeletePlayer = (playerId: string) => {
    setPlayers((prev) => prev.filter((p) => p.id !== playerId));
    if (!guestMode && authUser && authUser.emailVerified) {
      void deleteUserPlayerFromCloud(authUser, playerId).catch((err) => {
        console.warn('Player cloud delete deferred:', err);
      });
      if (isDefaultCharacterId(playerId)) {
        markDefaultCharacterHiddenLocal(playerId, true, authUser.uid);
        void upsertUserCloudOverride(authUser, playerId, {
          hidden: true,
          customName: '',
          customCategory: '',
        }).catch((err) => {
          console.warn('Default character hide override deferred:', err);
        });
      }
    }
    setDraft((prev) => ({
      ...prev,
      lal: [
        prev.lal[0] === playerId ? null : prev.lal[0],
        prev.lal[1] === playerId ? null : prev.lal[1],
      ],
      neela: [
        prev.neela[0] === playerId ? null : prev.neela[0],
        prev.neela[1] === playerId ? null : prev.neela[1],
      ],
    }));
    setPlayerModalOpen(false);
    setEditingPlayer(null);
  };

  const handleQuickRenamePlayer = (playerId: string, nextName: string) => {
    const cleanName = nextName.trim().slice(0, 18);
    if (!cleanName) return;
    let updatedPlayer: Player | null = null;
    setPlayers((prev) =>
      prev.map((p) => {
        if (p.id !== playerId) return p;
        updatedPlayer = { ...p, name: cleanName };
        return updatedPlayer;
      })
    );
    if (updatedPlayer && !guestMode && authUser && authUser.emailVerified) {
      void saveUserPlayerToCloud(authUser, updatedPlayer).catch((err) => {
        console.warn('Player cloud rename deferred:', err);
      });
    }
  };

  const handleRestoreDefaultCharacters = () => {
    const existingIds = new Set(players.map((p) => p.id));
    const missingDefaults = DEFAULT_CHARACTERS.filter((dc) => !existingIds.has(dc.id));
    if (missingDefaults.length === 0) return;

    setPlayers((prev) =>
      [...prev, ...missingDefaults].sort((a, b) => a.createdAt - b.createdAt)
    );

    if (!guestMode && authUser && authUser.emailVerified) {
      clearDefaultCharacterHiddenLocal(authUser.uid);
      void clearUserDefaultCharacterOverrides(authUser).catch((err) => {
        console.warn('Default character override clear deferred:', err);
      });
      for (const dc of missingDefaults) {
        void saveUserPlayerToCloud(authUser, dc).catch((err) => {
          console.warn('Default character restore deferred:', err);
        });
      }
    }
  };

  const handleSelectSlot = (team: TeamId, index: 0 | 1, value: string) => {
    if (value === '__new__') {
      openNewPlayerForSlot(team, index);
      return;
    }
    const chosenId = value || null;
    setDraft((prev) => {
      // If chosen player is already in another slot, swap/clear that other slot cleanly
      const nextLal: [string | null, string | null] = [...prev.lal] as [string | null, string | null];
      const nextNeela: [string | null, string | null] = [...prev.neela] as [
        string | null,
        string | null,
      ];
      if (chosenId) {
        if (nextLal[0] === chosenId) nextLal[0] = null;
        if (nextLal[1] === chosenId) nextLal[1] = null;
        if (nextNeela[0] === chosenId) nextNeela[0] = null;
        if (nextNeela[1] === chosenId) nextNeela[1] = null;
      }
      if (team === 'lal') nextLal[index] = chosenId;
      else nextNeela[index] = chosenId;
      return { ...prev, lal: nextLal, neela: nextNeela };
    });
  };

  const handleQuickSampleSquad = () => {
    const names = ['Bilal', 'Sultan', 'Khan', 'Saad'];
    const created: Player[] = [...players];
    const ids: string[] = [];

    names.forEach((n, idx) => {
      const existing = created.find((p) => p.name.toLowerCase() === n.toLowerCase());
      if (existing) {
        ids.push(existing.id);
      } else {
        const p: Player = {
          id: `ply_sample_${Date.now()}_${idx}`,
          name: n,
          outfitVariant: (idx % 3) as 0 | 1 | 2,
          createdAt: Date.now() + idx,
        };
        created.push(p);
        ids.push(p.id);
        if (authUser && authUser.emailVerified) {
          void saveUserPlayerToCloud(authUser, p).catch((err) => {
            console.warn('Sample player cloud save deferred:', err);
          });
        }
      }
    });

    setPlayers(created);
    setDraft((prev) => ({
      ...prev,
      lal: [ids[0], ids[1]],
      neela: [ids[2], ids[3]],
    }));
  };

  const lalMatchPlayers = useMemo<[Player, Player] | null>(() => {
    const p1 = getPlayerById(draft.lal[0]);
    const p2 = getPlayerById(draft.lal[1]);
    return p1 && p2 ? [p1, p2] : null;
  }, [draft.lal, getPlayerById]);

  const neelaMatchPlayers = useMemo<[Player, Player] | null>(() => {
    const p1 = getPlayerById(draft.neela[0]);
    const p2 = getPlayerById(draft.neela[1]);
    return p1 && p2 ? [p1, p2] : null;
  }, [draft.neela, getPlayerById]);

  const handleStartMatch = () => {
    if (!hasFourDistinctPlayers || !lalMatchPlayers || !neelaMatchPlayers) return;
    clearPendingVictory();
    pendingWinningMatchIdRef.current = null;
    soundEngine.stopAllAudio();
    soundEngine.playStrikerClack();
    setBoards([]);
    setWinner(null);
    setScreen('MATCH');
  };

  const handleAddBoard = (teamId: TeamId, points: number) => {
    if (!lalMatchPlayers || !neelaMatchPlayers || matchFinishedRef.current) return;
    const entry: BoardEntry = {
      id: `brd_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      boardNumber: boards.length + 1,
      teamId,
      points,
      timestamp: Date.now(),
    };
    const nextBoards = [...boards, entry];
    setBoards(nextBoards);

    const nextLal = nextBoards
      .filter((b) => b.teamId === 'lal')
      .reduce((sum, b) => sum + b.points, 0);
    const nextNeela = nextBoards
      .filter((b) => b.teamId === 'neela')
      .reduce((sum, b) => sum + b.points, 0);

    const winTeam: TeamId | null =
      nextLal >= draft.targetScore ? 'lal' : nextNeela >= draft.targetScore ? 'neela' : null;

    if (winTeam) {
      matchFinishedRef.current = true;
      const matchId = `mat_${Date.now()}`;
      pendingWinningMatchIdRef.current = matchId;
      const record: MatchRecord = {
        id: matchId,
        dateIso: new Date().toISOString(),
        targetScore: draft.targetScore,
        totalBoards: nextBoards.length,
        winner: winTeam,
        lalTeamName: draft.teamNames.lal,
        neelaTeamName: draft.teamNames.neela,
        lalScore: nextLal,
        neelaScore: nextNeela,
        lalPlayers: [
          {
            id: lalMatchPlayers[0].id,
            name: lalMatchPlayers[0].name,
            headImageDataUrl: lalMatchPlayers[0].headImageDataUrl,
            outfitVariant: lalMatchPlayers[0].outfitVariant,
          },
          {
            id: lalMatchPlayers[1].id,
            name: lalMatchPlayers[1].name,
            headImageDataUrl: lalMatchPlayers[1].headImageDataUrl,
            outfitVariant: lalMatchPlayers[1].outfitVariant,
          },
        ],
        neelaPlayers: [
          {
            id: neelaMatchPlayers[0].id,
            name: neelaMatchPlayers[0].name,
            headImageDataUrl: neelaMatchPlayers[0].headImageDataUrl,
            outfitVariant: neelaMatchPlayers[0].outfitVariant,
          },
          {
            id: neelaMatchPlayers[1].id,
            name: neelaMatchPlayers[1].name,
            headImageDataUrl: neelaMatchPlayers[1].headImageDataUrl,
            outfitVariant: neelaMatchPlayers[1].outfitVariant,
          },
        ],
        boards: nextBoards,
      };
      setMatches((prev) => [record, ...prev]);
      if (authUser && authUser.emailVerified) {
        void saveUserMatchToCloud(authUser, record).catch((err) => {
          console.warn('Match cloud save deferred:', err);
        });
      }

      // Brief beat to see score update, then launch Pashto Attan Victory screen
      victoryTimerRef.current = window.setTimeout(() => {
        victoryTimerRef.current = null;
        pendingWinningMatchIdRef.current = null;
        setWinner(winTeam);
        setScreen('VICTORY');
      }, 650);
    }
  };

  const handleUndoBoard = () => {
    const undoneMatchId = pendingWinningMatchIdRef.current;
    if (victoryTimerRef.current !== null && undoneMatchId) {
      clearPendingVictory();
      pendingWinningMatchIdRef.current = null;
      setMatches((prev) => prev.filter((m) => m.id !== undoneMatchId));
      if (authUser && authUser.emailVerified) {
        void deleteUserMatchFromCloud(authUser, undoneMatchId).catch((err) => {
          console.warn('Pending match rollback deferred:', err);
        });
      }
    }
    setBoards((prev) => prev.slice(0, -1));
  };

  const handleDeleteMatch = (matchId: string) => {
    setMatches((prev) => prev.filter((m) => m.id !== matchId));
    if (authUser && authUser.emailVerified) {
      void deleteUserMatchFromCloud(authUser, matchId).catch((err) => {
        console.warn('Match cloud delete deferred:', err);
      });
    }
  };

  const handleClearHistory = () => {
    const toDelete = [...matches];
    setMatches([]);
    if (authUser && authUser.emailVerified) {
      for (const m of toDelete) {
        void deleteUserMatchFromCloud(authUser, m.id).catch((err) => {
          console.warn('Match history clear deferred:', err);
        });
      }
    }
  };

  const handleDeleteMatchEntry = (matchId: string, boardId: string) => {
    const target = matches.find((m) => m.id === matchId);
    if (!target) return;

    const remaining = target.boards
      .filter((b) => b.id !== boardId)
      .map((b, idx) => ({ ...b, boardNumber: idx + 1 }));

    if (remaining.length === 0) {
      setMatches((prev) => prev.filter((m) => m.id !== matchId));
      if (authUser && authUser.emailVerified) {
        void deleteUserMatchFromCloud(authUser, matchId).catch((err) => {
          console.warn('Match cloud delete deferred:', err);
        });
      }
      return;
    }

    const nextLal = remaining
      .filter((b) => b.teamId === 'lal')
      .reduce((sum, b) => sum + b.points, 0);
    const nextNeela = remaining
      .filter((b) => b.teamId === 'neela')
      .reduce((sum, b) => sum + b.points, 0);
    const nextWinner: TeamId =
      nextLal === nextNeela ? target.winner : nextLal > nextNeela ? 'lal' : 'neela';

    const updatedRecord: MatchRecord = {
      ...target,
      boards: remaining,
      totalBoards: remaining.length,
      lalScore: nextLal,
      neelaScore: nextNeela,
      winner: nextWinner,
    };

    setMatches((prev) => prev.map((m) => (m.id === matchId ? updatedRecord : m)));
    if (authUser && authUser.emailVerified) {
      void saveUserMatchToCloud(authUser, updatedRecord).catch((err) => {
        console.warn('Match cloud update deferred:', err);
      });
    }
  };

  const lalTotal = boards
    .filter((b) => b.teamId === 'lal')
    .reduce((s, b) => s + b.points, 0);
  const neelaTotal = boards
    .filter((b) => b.teamId === 'neela')
    .reduce((s, b) => s + b.points, 0);

  if (!authReady) {
    return (
      <div className="min-h-screen bg-carrom-dots flex items-center justify-center p-6">
        <div className="comic-card rounded-3xl px-7 py-6 text-center flex flex-col items-center gap-3">
          <div className="w-16 h-16 rounded-2xl border-[3px] border-[#18192B] bg-[#18192B] shadow-[0_4px_0_#18192B] overflow-hidden">
            <img
              src={strikerLogoImg}
              alt="Striker Khan"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <p className="font-display text-xl font-bold text-[#18192B]">Loading Striker Khan...</p>
        </div>
      </div>
    );
  }

  if (!guestMode && (!authUser || !authUser.emailVerified)) {
    return (
      <LoginScreen
        unverifiedUser={authUser && !authUser.emailVerified ? authUser : null}
        onUserVerified={(verifiedUser) => {
          setGuestStorageMode(false);
          setGuestMode(false);
          setAuthUser(verifiedUser);
        }}
        onContinueAsGuest={() => {
          setGuestMode(true);
        }}
      />
    );
  }

  const accountLabel = guestMode
    ? 'Guest'
    : authUser?.displayName?.trim() || authUser?.email?.split('@')[0] || 'Account';

  return (
    <>
      {screen === 'SETUP' && (
        <div className="min-h-screen lg:h-dvh lg:overflow-hidden bg-carrom-dots pb-10 lg:pb-3 lg:flex lg:flex-col lg:justify-center">
          <div className="w-full max-w-5xl xl:max-w-6xl 2xl:max-w-[1600px] mx-auto px-3 sm:px-6 lg:px-8 pt-4 sm:pt-7 lg:pt-2">
            {/* Top Header */}
            <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 sm:gap-4 lg:gap-3">
              <div className="flex items-center sm:items-start lg:items-center gap-3 sm:gap-4 lg:gap-3 min-w-0">
                <div className="w-12 h-12 sm:w-16 sm:h-16 lg:w-12 lg:h-12 xl:w-14 xl:h-14 rounded-xl sm:rounded-2xl border-[3px] border-[#18192B] bg-[#18192B] shadow-[0_4px_0_#18192B] overflow-hidden shrink-0">
                  <img
                    src={strikerLogoImg}
                    alt="Striker Khan 3D fiery striker emblem with Rabab and Pagrri"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="min-w-0">
                  <h1 className="font-display text-3xl sm:text-5xl lg:text-3xl xl:text-4xl font-bold leading-[0.98] tracking-tight">
                    <span className="text-[#18192B]">Striker </span>
                    <span className="text-[#E12D39]">Khan</span>
                  </h1>
                  <p className="mt-1 sm:mt-1.5 lg:mt-0.5 text-xs sm:text-base lg:text-xs xl:text-sm font-medium text-[#3B3C4E] max-w-md lg:max-w-none lg:truncate">
                    Pick your teams. Partners sit across the board. Snap selfies for funny bobbleheads!
                  </p>
                </div>
              </div>

              <div className="w-full lg:w-auto flex flex-nowrap items-center justify-center lg:justify-end gap-1.5 sm:gap-2.5 2xl:gap-3">
                <button
                  type="button"
                  onClick={() => setSoundModalOpen(true)}
                  className="comic-btn bg-white text-[#18192B] px-2.5 sm:px-3.5 2xl:px-5 h-9 sm:h-11 2xl:h-12 rounded-full text-xs sm:text-sm 2xl:text-base font-bold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Music className="w-3.5 h-3.5 sm:w-4 sm:h-4 2xl:w-5 2xl:h-5 text-[#E12D39] shrink-0" />
                  <span className="sm:hidden">Sound</span>
                  <span className="hidden sm:inline">Sound &amp; Music</span>
                  {customSounds.length > 0 && (
                    <span className="text-[11px] sm:text-xs 2xl:text-sm font-extrabold text-[#1D56E2] tabular-nums">
                      ({customSounds.length})
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setPastModalOpen(true)}
                  className="comic-btn bg-white text-[#18192B] px-2.5 sm:px-3.5 2xl:px-5 h-9 sm:h-11 2xl:h-12 rounded-full text-xs sm:text-sm 2xl:text-base font-bold flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0"
                >
                  <History className="w-3.5 h-3.5 sm:w-4 sm:h-4 2xl:w-5 2xl:h-5 shrink-0" />
                  <span>Past</span>
                </button>
                <button
                  type="button"
                  onClick={handleToggleMute}
                  aria-label={soundPrefs.muted ? 'Unmute sounds' : 'Mute sounds'}
                  className="comic-btn bg-white text-[#18192B] w-9 h-9 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center shrink-0"
                >
                  {soundPrefs.muted ? (
                    <VolumeX className="w-4 h-4 2xl:w-5 2xl:h-5 text-[#E12D39]" />
                  ) : (
                    <Volume2 className="w-4 h-4 2xl:w-5 2xl:h-5" />
                  )}
                </button>
                {guestMode ? (
                  <button
                    type="button"
                    onClick={handleExitGuestMode}
                    title="Guest Mode (nothing is saved) — click to sign in"
                    className="comic-btn bg-[#FFF5CC] text-[#18192B] px-2.5 sm:px-3.5 2xl:px-4 h-9 sm:h-11 2xl:h-12 rounded-full text-xs sm:text-sm 2xl:text-base font-bold flex items-center gap-1 sm:gap-1.5 min-w-0 shrink whitespace-nowrap"
                  >
                    <span className="sm:hidden truncate">Guest</span>
                    <span className="hidden sm:inline truncate">Guest · Sign In</span>
                    <LogIn className="w-3.5 h-3.5 2xl:w-4 2xl:h-4 text-[#1D56E2] shrink-0" />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void signOutFirebase()}
                    title={`Signed in as ${authUser?.email || accountLabel} — click to sign out`}
                    className="comic-btn bg-[#FFF8DC] text-[#18192B] px-2.5 sm:px-3.5 2xl:px-4 h-9 sm:h-11 2xl:h-12 rounded-full text-xs sm:text-sm 2xl:text-base font-bold flex items-center gap-1 sm:gap-1.5 min-w-0 shrink max-w-[132px] sm:max-w-[180px] 2xl:max-w-[220px] whitespace-nowrap"
                  >
                    <span className="truncate">{accountLabel}</span>
                    <LogOut className="w-3.5 h-3.5 2xl:w-4 2xl:h-4 text-[#E12D39] shrink-0" />
                  </button>
                )}
              </div>
            </header>

            {guestMode && (
              <div
                style={{ backgroundColor: '#FFF5CC', backgroundImage: 'linear-gradient(#FFF5CC, #FFF5CC)', color: '#18192B' }}
                className="mt-3 sm:mt-4 lg:mt-2 rounded-2xl border-2 border-[#18192B] bg-[#FFF5CC] px-3.5 py-2 lg:py-1 flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm lg:text-xs font-semibold text-[#18192B]"
              >
                <span>
                  Guest Mode — Default audio works, but characters, match scores &amp; added music won&apos;t be saved after you leave.
                </span>
                <button
                  type="button"
                  onClick={handleExitGuestMode}
                  className="text-xs sm:text-sm lg:text-xs font-bold text-[#1D56E2] hover:underline shrink-0"
                >
                  Sign in to save
                </button>
              </div>
            )}

            {/* Two Team Selection Cards */}
            <div className="mt-5 sm:mt-6 lg:mt-3 grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5 lg:gap-4 items-stretch">
              {(['lal', 'neela'] as TeamId[]).map((teamId) => {
                const isLal = teamId === 'lal';
                const teamLabel = draft.teamNames[teamId];
                const teamColor = isLal ? '#E12D39' : '#1D56E2';
                const slots = draft[teamId];

                return (
                  <section
                    key={teamId}
                    className="comic-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-5 lg:p-3.5 flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-center gap-2.5 mb-4 lg:mb-2 min-h-[36px] lg:min-h-[34px]">
                        <span
                          aria-hidden="true"
                          className="w-3.5 h-3.5 rounded-full border-2 border-[#18192B] shrink-0"
                          style={{ backgroundColor: teamColor }}
                        />
                        {editingTeamName === teamId ? (
                          <form
                            onSubmit={(e) => {
                              e.preventDefault();
                              handleRenameTeam(teamId, teamNameDraft);
                              setEditingTeamName(null);
                            }}
                            className="flex items-center gap-2 flex-1 min-w-0"
                          >
                            <input
                              autoFocus
                              type="text"
                              maxLength={22}
                              placeholder="Enter custom team name..."
                              value={teamNameDraft}
                              onChange={(e) => setTeamNameDraft(e.target.value)}
                              onBlur={() => {
                                handleRenameTeam(teamId, teamNameDraft);
                                setEditingTeamName(null);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Escape') {
                                  setEditingTeamName(null);
                                }
                              }}
                              aria-label={`Edit ${teamLabel} name`}
                              style={{ backgroundColor: '#FFFFFF', color: '#18192B' }}
                              className="w-full min-w-0 rounded-full border-2 border-[#18192B] bg-white px-3.5 py-1 text-base lg:text-sm font-bold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38]"
                            />
                            <button
                              type="submit"
                              aria-label="Save team name"
                              className="comic-btn bg-[#F6CA38] text-[#18192B] w-9 h-9 lg:w-8 lg:h-8 rounded-full flex items-center justify-center shrink-0"
                            >
                              <Check className="w-4 h-4" />
                            </button>
                          </form>
                        ) : (
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            <select
                              aria-label={`Select name for Team ${isLal ? '1' : '2'}`}
                              value={teamLabel}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === CUSTOM_TEAM_NAME_VALUE) {
                                  setTeamNameDraft(isPresetTeamName(teamLabel) ? '' : teamLabel);
                                  setEditingTeamName(teamId);
                                } else {
                                  handleRenameTeam(teamId, val);
                                }
                              }}
                              style={{
                                backgroundColor: '#FFFFFF',
                                color: teamColor,
                              }}
                              className="font-display min-w-0 flex-1 max-w-[200px] sm:max-w-[220px] rounded-full border-2 border-[#18192B] bg-white px-3.5 py-1 text-lg sm:text-xl lg:text-lg font-bold focus:outline-none focus:ring-2 focus:ring-[#F6CA38] cursor-pointer truncate"
                            >
                              {!isPresetTeamName(teamLabel) && (
                                <option value={teamLabel} style={{ color: '#18192B' }}>
                                  {teamLabel}
                                </option>
                              )}
                              {TEAM_NAME_PRESETS.map((preset) => (
                                <option key={preset} value={preset} style={{ color: '#18192B' }}>
                                  {preset}
                                </option>
                              ))}
                              <option value={CUSTOM_TEAM_NAME_VALUE} style={{ color: '#18192B' }}>
                                Custom...
                              </option>
                            </select>
                            <button
                              type="button"
                              onClick={() => {
                                setTeamNameDraft(teamLabel);
                                setEditingTeamName(teamId);
                              }}
                              title="Enter custom team name"
                              aria-label={`Type custom name for ${teamLabel}`}
                              className="comic-btn bg-white text-[#18192B] w-8 h-8 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                            >
                              <Pencil className="w-3.5 h-3.5 text-[#585A70]" />
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-3 sm:space-y-3.5 lg:space-y-2.5">
                        {([0, 1] as const).map((slotIdx) => {
                          const selectedId = slots[slotIdx];
                          const player = getPlayerById(selectedId);

                          return (
                            <div
                              key={slotIdx}
                              style={{ backgroundColor: '#F4F0DF', backgroundImage: 'linear-gradient(#F4F0DF, #F4F0DF)' }}
                              className="rounded-2xl bg-[#F4F0DF] px-3 py-3.5 sm:py-4 lg:py-1.5 lg:px-3 flex items-center gap-3"
                            >
                              <BobbleheadAvatar
                                name={player?.name}
                                headImageDataUrl={player?.headImageDataUrl}
                                teamId={teamId}
                                outfitVariant={player?.outfitVariant ?? 0}
                                emptyPlaceholder={!player}
                                showNameBadge={false}
                                size="sm"
                                className="shrink-0 lg:scale-[0.76] lg:-my-3"
                              />

                              <div className="flex-1 min-w-0">
                                <label
                                  htmlFor={`${teamId}-p${slotIdx}`}
                                  className="block text-[11px] font-extrabold tracking-wider text-[#585A70] uppercase mb-1 lg:mb-0.5"
                                >
                                  Player {slotIdx + 1}
                                </label>
                                <div className="flex items-center gap-2">
                                  <select
                                    id={`${teamId}-p${slotIdx}`}
                                    value={selectedId ?? ''}
                                    onChange={(e) =>
                                      handleSelectSlot(teamId, slotIdx, e.target.value)
                                    }
                                    style={{ backgroundColor: '#FFFFFF', color: '#18192B' }}
                                    className="w-full min-w-0 rounded-full border-2 border-[#18192B] bg-white px-3.5 py-2 lg:py-1.5 text-sm font-bold text-[#18192B] focus:outline-none focus:ring-2 focus:ring-[#F6CA38] min-h-[44px] lg:min-h-[40px] truncate cursor-pointer"
                                  >
                                    <option value="">Choose player...</option>
                                    {players.map((p) => (
                                      <option key={p.id} value={p.id}>
                                        {p.name}
                                      </option>
                                    ))}
                                    <option value="__new__">+ Add new player...</option>
                                  </select>

                                  {player && (
                                    <button
                                      type="button"
                                      onClick={() => openEditPlayer(player, teamId)}
                                      aria-label={`Edit ${player.name}`}
                                      title={`Edit ${player.name}`}
                                      className="comic-btn bg-white text-[#18192B] w-10 h-10 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center shrink-0"
                                    >
                                      <Pencil className="w-4 h-4 2xl:w-5 2xl:h-5" />
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => openNewPlayerForSlot(teamId, slotIdx)}
                                    aria-label={`Add new player for ${teamLabel} Player ${slotIdx + 1}`}
                                    title="Snap selfie / add player"
                                    className="comic-btn bg-[#F6CA38] text-[#18192B] w-10 h-10 sm:w-11 sm:h-11 2xl:w-12 2xl:h-12 rounded-full flex items-center justify-center shrink-0"
                                  >
                                    <UserPlus className="w-4 h-4 2xl:w-5 2xl:h-5 stroke-[2.4]" />
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>

            {/* Bottom Row: Compact Single-Line Winning Score + Sound Studio & Start Match */}
            <div className="mt-4 sm:mt-5 lg:mt-3 grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5 lg:gap-4 items-stretch">
              <section className="lg:col-span-5 comic-card rounded-[24px] sm:rounded-[28px] px-3.5 py-3 sm:px-5 sm:py-4 lg:px-4 lg:py-2.5 flex items-center justify-between gap-2 sm:gap-3">
                <h2 className="font-display text-[15px] sm:text-xl lg:text-lg font-bold text-[#18192B] leading-tight whitespace-nowrap">
                  Winning score
                </h2>
                <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
                  {[24, 25].map((scoreOpt) => {
                    const isActive =
                      draft.targetScore === scoreOpt && customTargetInput === '';
                    return (
                      <button
                        key={scoreOpt}
                        type="button"
                        onClick={() => {
                          setCustomTargetInput('');
                          setDraft((p) => ({ ...p, targetScore: scoreOpt }));
                        }}
                        className={`comic-btn px-3 sm:px-4 lg:px-4 h-10 sm:h-11 lg:h-10 rounded-full text-sm sm:text-lg lg:text-base font-extrabold tabular-nums ${
                          isActive
                            ? 'bg-[#18192B] text-white'
                            : 'bg-white text-[#18192B]'
                        }`}
                      >
                        {scoreOpt}
                      </button>
                    );
                  })}

                  <input
                    type="number"
                    min={1}
                    max={150}
                    aria-label="Custom winning score"
                    placeholder="Custom"
                    value={customTargetInput}
                    onChange={(e) => {
                      const raw = e.target.value;
                      setCustomTargetInput(raw);
                      const parsed = parseInt(raw, 10);
                      if (!Number.isNaN(parsed) && parsed > 0) {
                        setDraft((p) => ({ ...p, targetScore: Math.min(150, parsed) }));
                      }
                    }}
                    className={`w-[68px] sm:w-24 lg:w-20 h-10 sm:h-11 lg:h-10 rounded-full border-2 border-[#18192B] px-2 text-center text-xs sm:text-base lg:text-sm font-extrabold tabular-nums focus:outline-none focus:ring-2 focus:ring-[#F6CA38] ${
                      customTargetInput !== ''
                        ? 'bg-[#18192B] text-white placeholder:text-white/70'
                        : 'bg-white text-[#18192B] placeholder:font-bold placeholder:text-[#585A70]'
                    }`}
                  />
                </div>
              </section>

              <section className="lg:col-span-7 comic-card rounded-[24px] sm:rounded-[28px] p-4 sm:p-5 lg:px-4 lg:py-2.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex items-center justify-between gap-2.5 lg:flex-1 min-w-0">
                  <div className="min-w-0">
                    <h2 className="font-display text-lg lg:text-base font-bold text-[#18192B] truncate">
                      Sound Effects &amp; Music
                    </h2>
                    <p className="text-xs text-[#4B4D63] lg:truncate">
                      {customSounds.length > 0
                        ? `${customSounds.length} clips ready`
                        : 'Cloud defaults load automatically.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSoundModalOpen(true)}
                    className="comic-btn bg-[#F6CA38] text-[#18192B] px-3.5 py-2 lg:py-1.5 rounded-full text-xs font-bold shrink-0 min-h-[42px] lg:min-h-[38px]"
                  >
                    Manage
                  </button>
                </div>

                <button
                  type="button"
                  disabled={!hasFourDistinctPlayers}
                  onClick={handleStartMatch}
                  className={`comic-btn w-full lg:w-auto lg:min-w-[200px] py-3.5 lg:py-2 px-6 rounded-full text-lg lg:text-base font-bold flex items-center justify-center gap-2 min-h-[54px] lg:min-h-[46px] shrink-0 ${
                    hasFourDistinctPlayers
                      ? 'bg-[#E12D39] text-white'
                      : 'bg-[#EB9B52] text-white/85 border-[#18192B]/40 cursor-not-allowed'
                  }`}
                >
                  <Play className="w-5 h-5 fill-current" />
                  Start match
                </button>
              </section>
            </div>

            <div className="mt-4 lg:mt-2.5 text-center space-y-2 lg:space-y-0 lg:flex lg:items-center lg:justify-center lg:gap-4">
              {!hasFourDistinctPlayers && (
                <p className="text-xs sm:text-sm font-semibold text-[#3B3C4E]">
                  Choose 4 different players to start.
                </p>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setCharactersModalOpen(true)}
                  className="comic-btn bg-white text-[#18192B] px-4 py-2 lg:py-1.5 rounded-full text-xs sm:text-sm font-bold inline-flex items-center gap-1.5"
                >
                  <Users className="w-4 h-4 text-[#1D56E2]" />
                  <span>Manage Characters ({players.length})</span>
                </button>

                {!hasFourDistinctPlayers && players.length < 4 && (
                  <button
                    type="button"
                    onClick={handleQuickSampleSquad}
                    className="text-xs sm:text-sm font-bold text-[#1D56E2] hover:underline"
                  >
                    Or fill with sample players
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {screen === 'MATCH' && lalMatchPlayers && neelaMatchPlayers && (
        <MatchArena
          teamNames={draft.teamNames}
          lalPlayers={lalMatchPlayers}
          neelaPlayers={neelaMatchPlayers}
          targetScore={draft.targetScore}
          boards={boards}
          soundPrefs={soundPrefs}
          onRenameTeam={handleRenameTeam}
          onAddBoard={handleAddBoard}
          onUndoBoard={handleUndoBoard}
          onToggleMute={handleToggleMute}
          onOpenPastMatches={() => setPastModalOpen(true)}
          onOpenSoundStudio={() => setSoundModalOpen(true)}
          onExitMatch={() => {
            clearPendingVictory();
            pendingWinningMatchIdRef.current = null;
            setScreen('SETUP');
          }}
          shortcutsDisabled={
            playerModalOpen || soundModalOpen || charactersModalOpen || pastModalOpen
          }
        />
      )}

      {screen === 'VICTORY' && winner && lalMatchPlayers && neelaMatchPlayers && (
        <VictoryScreen
          winner={winner}
          teamNames={draft.teamNames}
          lalPlayers={lalMatchPlayers}
          neelaPlayers={neelaMatchPlayers}
          lalScore={lalTotal}
          neelaScore={neelaTotal}
          totalBoards={boards.length}
          soundPrefs={soundPrefs}
          onToggleMute={handleToggleMute}
          onOpenSoundStudio={() => setSoundModalOpen(true)}
          onRematch={handleStartMatch}
          onNewTeams={() => setScreen('SETUP')}
        />
      )}

      {/* Modals */}
      <PlayerModal
        isOpen={playerModalOpen}
        defaultTeam={playerModalTeam}
        editingPlayer={editingPlayer}
        onClose={() => {
          setPlayerModalOpen(false);
          setEditingPlayer(null);
          setPlayerModalSlot(null);
        }}
        onSave={handleSavePlayer}
        onDelete={handleDeletePlayer}
      />

      <SoundStudioModal
        isOpen={soundModalOpen}
        isGuest={guestMode}
        prefs={soundPrefs}
        onUpdatePrefs={handleUpdateSoundPrefs}
        onClose={() => setSoundModalOpen(false)}
        onSoundsChanged={() => void refreshCustomSounds()}
        onExitGuest={handleExitGuestMode}
      />

      <CharactersModal
        isOpen={charactersModalOpen}
        players={players}
        onClose={() => setCharactersModalOpen(false)}
        onAddNew={() => {
          setEditingPlayer(null);
          setPlayerModalTeam('lal');
          setPlayerModalSlot(null);
          setPlayerModalOpen(true);
        }}
        onEditFull={(player) => openEditPlayer(player, 'lal')}
        onQuickRename={handleQuickRenamePlayer}
        onDelete={handleDeletePlayer}
        onRestoreDefaults={handleRestoreDefaultCharacters}
      />

      <PastMatchesModal
        isOpen={pastModalOpen}
        isGuest={guestMode}
        matches={matches}
        onClose={() => setPastModalOpen(false)}
        onClearHistory={handleClearHistory}
        onDeleteMatch={handleDeleteMatch}
        onDeleteMatchEntry={handleDeleteMatchEntry}
      />
    </>
  );
}
