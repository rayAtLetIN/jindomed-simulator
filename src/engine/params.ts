import type { Params, SimGroup, SimSwitches } from './types';

export function getDefaultSwitches(group: SimGroup): SimSwitches {
  switch (group) {
    case 'smart':
      return {
        useLayeredAssignment: true,
        useAging: true,
        useDueScore: true,
        useElevatorForecast: true,
        useSpaceTimeReservation: true,
        useP0Preemption: true,
        allowReassign: true,
        useComfortCost: true,
      };
    case 'fair_forecast':
      return {
        useLayeredAssignment: false,
        useAging: true,
        useDueScore: true,
        useElevatorForecast: true,
        useSpaceTimeReservation: false,
        useP0Preemption: true,
        allowReassign: false,
        useComfortCost: false,
      };
    case 'fair_reactive':
      return {
        useLayeredAssignment: false,
        useAging: true,
        useDueScore: true,
        useElevatorForecast: false,
        useSpaceTimeReservation: false,
        useP0Preemption: true,
        allowReassign: false,
        useComfortCost: false,
      };
    case 'legacy':
      return {
        useLayeredAssignment: false,
        useAging: false,
        useDueScore: false,
        useElevatorForecast: false,
        useSpaceTimeReservation: false,
        useP0Preemption: true,
        allowReassign: false,
        useComfortCost: false,
      };
  }
}

// Default simulation parameters centralized per Spec Section 6 & 12.5
export const DEFAULT_PARAMS: Params = {
  // Task dynamic score & wait limits (Tech Doc 5.4, Handbook 2.2, Spec 6.2)
  baseScores: {
    P0: 1000,
    P1: 500,
    P2: 200,
    P3: 100,
    P4: 10,
  },
  waitLimitsMin: {
    P0: 0,
    P1: 5,
    P2: 15,
    P3: 20,
    P4: 60,
  },
  kAgePerMin: 5, // Spec 6.2: 5 pts/min aging so P3 catches P2 at 20 min
  kDue: 300, // Spec 6.2
  tReserveMin: 10, // Spec 6.2

  // Hungarian assignment weights (Tech Doc 6.2, Spec 6.3)
  wP: 3,
  bMin: 30,
  wB: 0.2,
  wS: 2,
  minBatteryDispatch: 20, // Spec 6.9: below 20% stops taking new jobs
  disqualifyCost: 1e6, // Handbook 6.3: BIG constant
  dispatchIntervalS: 1, // Spec 6.1: 1s cycle
  // v1.1 / TD v3.1 Layered Hungarian parameters
  serviceRewardS: 3600, // M in seconds
  batteryPenaltyS: 180, // seconds penalty when below bMin
  reassignPenaltyS: 120, // seconds penalty for task switch
  reassignMinGainS: 60, // A3: minimum gain threshold to allow reassign

  // Time-varying A* & kinematics (Tech Doc 6.3, 7.2, Spec 6.4, 6.9)
  speedEmpty: 1.0, // m/s
  speedLoaded: 0.6, // m/s
  speedTurnEmpty: 0.4, // m/s
  speedTurnLoaded: 0.3, // m/s
  speedSingleLaneLoaded: 0.5, // m/s
  alpha: 1.5, // congestion multiplier
  beta: 2.0, // seconds per turn (>30 deg)
  turnAngleDeg: 30,
  thresholdPenaltyS: 5, // seconds per threshold
  slopePenaltyPerDegS: 3, // seconds per slope degree
  comfortWeightS: 10, // comfort * 10s
  loadedComfortMultiplier: 1.5, // Spec 6.4: 1.5x penalties when loaded
  maxLoadedSlopeDeg: 2, // Tech Doc 2.7, Spec 6.4

  // Rolling-Window Prioritized Space-Time A* (TD 6.4, Spec 6.5)
  timeSlotS: 1,
  stHorizonS: 120,
  goalHoldSlots: 10,
  stMoveBias: 0.01,
  junctionWaitExtraCost: 0.25, // Handbook 7.4: prefer waiting at bays over junctions
  replanLagThresholdS: 15, // Balanced between Spec 6.1 (10s) and Tech Doc 6.6 (30s)
  elevatorChangeReplanS: 30, // Spec 6.1
  stNoPathAlertS: 30, // Spec 6.5

  // Elevator model (Tech Doc 9.4, Spec 6.7)
  rideTimePerFloorS: 6,
  doorTimeS: 8,
  bedBoardTimeS: 10,
  personBoardTimeS: 6,
  lambdaMinPerPerson: 0.1,
  cycleSmoothAlpha: 0.2,
  defaultCycleMin: 1.5,

  // Robot docking, undocking & battery (Tech Doc 2.2, Spec 6.9)
  // 20s drive-in + 3s read + 8s extend + 5s lift + 6s clamp + 4s preload + 10s self-check = 56s
  dockingStepDurationsS: [20, 3, 8, 5, 6, 4, 10],
  undockingDurationS: 30,
  disinfectionDurationS: 300, // Spec 6.2: 5 min at standby disinfection point
  batteryDrainEmptyPerMin: 0.3,
  batteryDrainLoadedPerMin: 0.5,
  batteryChargePerMin: 2.0,
  dualLaneHeadwayMm: 3000, // Spec 6.6: 3m headway
  lobbyCapacityBeds: 2, // Spec 6.6: max 2 beds waiting at lobby
  oxygenSafeLimitMin: 30, // Tech Doc 5.5
  crowdUpdateIntervalS: 5, // Spec 6.8
  // v1.1 / TD v3.1 control & evaluation parameters
  trackCapMin: 60,
  collisionDistMm: 800,
  nearMissDistMm: 1500,
  minHeadwayS: 2,
  maxLookaheadSegments: 2,
  bedLengthMm: 2200,
  revokeAckDelayS: 0.5,
  revokeAckTimeoutS: 5.0,
  elevatorSwitchWaitS: 180,
  maxDeadlockCascadeDepth: 2,
};

export function cloneParams(p: Params = DEFAULT_PARAMS): Params {
  return {
    ...p,
    baseScores: { ...p.baseScores },
    waitLimitsMin: { ...p.waitLimitsMin },
    dockingStepDurationsS: [...p.dockingStepDurationsS],
  };
}
