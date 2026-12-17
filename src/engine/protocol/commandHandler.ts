// R7 Command Envelope & Robot-Side Ack Validation (TD 12.3, Spec R7, U20)

export type CommandKind = 'dispatch' | 'route' | 'cancel' | 'stop' | 'hold';

export interface CommandEnvelope {
  seq: number;
  command_id: string;
  robot_id: string;
  task_id: string;
  gen: number;
  issued_at: number;
  expires_s?: number;
  route_ver?: number;
  map_ver?: string;
  kind: CommandKind;
  payload?: unknown;
}

export interface CommandAck {
  t: number;
  command_id: string;
  seq: number;
  robot_id: string;
  gen: number;
  stage: 'received' | 'executed' | 'rejected';
  reason?: 'duplicate_command_id' | 'stale_gen' | 'expired' | 'stale_seq';
}

interface RobotProtocolState {
  currentGen: number;
  lastSeq: number;
  seenCommandIds: Set<string>;
}

export class RobotCommandHandler {
  private states = new Map<string, RobotProtocolState>();
  private acks: CommandAck[] = [];

  private getState(robotId: string): RobotProtocolState {
    let s = this.states.get(robotId);
    if (!s) {
      s = { currentGen: 0, lastSeq: 0, seenCommandIds: new Set() };
      this.states.set(robotId, s);
    }
    return s;
  }

  setRobotGen(robotId: string, gen: number): void {
    const st = this.getState(robotId);
    if (gen > st.currentGen) {
      st.currentGen = gen;
      st.lastSeq = 0;
    }
  }

  processCommand(
    env: CommandEnvelope,
    nowS: number,
    onExecute?: (env: CommandEnvelope) => void
  ): { executed: boolean; acks: CommandAck[] } {
    const st = this.getState(env.robot_id);
    const localAcks: CommandAck[] = [];

    // Robot always emits received ack first (R7)
    const receivedAck: CommandAck = {
      t: nowS,
      command_id: env.command_id,
      seq: env.seq,
      robot_id: env.robot_id,
      gen: env.gen,
      stage: 'received',
    };
    localAcks.push(receivedAck);
    this.acks.push(receivedAck);

    // Stop / hold commands ALWAYS execute immediately regardless of gen/expiry (R7)
    if (env.kind === 'stop' || env.kind === 'hold') {
      st.seenCommandIds.add(env.command_id);
      onExecute?.(env);
      const execAck: CommandAck = {
        t: nowS,
        command_id: env.command_id,
        seq: env.seq,
        robot_id: env.robot_id,
        gen: env.gen,
        stage: 'executed',
      };
      localAcks.push(execAck);
      this.acks.push(execAck);
      return { executed: true, acks: localAcks };
    }

    // Reject duplicate command_id
    if (st.seenCommandIds.has(env.command_id)) {
      const rej: CommandAck = {
        t: nowS,
        command_id: env.command_id,
        seq: env.seq,
        robot_id: env.robot_id,
        gen: env.gen,
        stage: 'rejected',
        reason: 'duplicate_command_id',
      };
      localAcks.push(rej);
      this.acks.push(rej);
      return { executed: false, acks: localAcks };
    }

    // Reject stale generation
    if (env.gen < st.currentGen) {
      const rej: CommandAck = {
        t: nowS,
        command_id: env.command_id,
        seq: env.seq,
        robot_id: env.robot_id,
        gen: env.gen,
        stage: 'rejected',
        reason: 'stale_gen',
      };
      localAcks.push(rej);
      this.acks.push(rej);
      return { executed: false, acks: localAcks };
    }

    // Reject expired command
    if (env.expires_s !== undefined && nowS > env.issued_at + env.expires_s) {
      const rej: CommandAck = {
        t: nowS,
        command_id: env.command_id,
        seq: env.seq,
        robot_id: env.robot_id,
        gen: env.gen,
        stage: 'rejected',
        reason: 'expired',
      };
      localAcks.push(rej);
      this.acks.push(rej);
      return { executed: false, acks: localAcks };
    }

    // Reject stale sequence within same generation
    if (env.gen === st.currentGen && env.seq <= st.lastSeq) {
      const rej: CommandAck = {
        t: nowS,
        command_id: env.command_id,
        seq: env.seq,
        robot_id: env.robot_id,
        gen: env.gen,
        stage: 'rejected',
        reason: 'stale_seq',
      };
      localAcks.push(rej);
      this.acks.push(rej);
      return { executed: false, acks: localAcks };
    }

    st.seenCommandIds.add(env.command_id);
    if (env.gen > st.currentGen) {
      st.currentGen = env.gen;
    }
    st.lastSeq = env.seq;
    onExecute?.(env);
    const execAck: CommandAck = {
      t: nowS,
      command_id: env.command_id,
      seq: env.seq,
      robot_id: env.robot_id,
      gen: env.gen,
      stage: 'executed',
    };
    localAcks.push(execAck);
    this.acks.push(execAck);
    return { executed: true, acks: localAcks };
  }

  getAcks(robotId?: string): CommandAck[] {
    if (!robotId) return [...this.acks];
    return this.acks.filter((a) => a.robot_id === robotId);
  }

  clear(): void {
    this.states.clear();
    this.acks = [];
  }
}
