export interface ScenarioStep<State, Action> {
  readonly name: string;
  readonly action: Action;
  readonly assert: (state: State) => void;
}

export interface ScenarioDefinition<State, Action> {
  readonly name: string;
  readonly initialState: () => State;
  readonly reduce: (state: State, action: Action) => State;
  readonly steps: readonly ScenarioStep<State, Action>[];
}

export function runScenario<State, Action>(scenario: ScenarioDefinition<State, Action>): State {
  let state = scenario.initialState();
  for (const step of scenario.steps) {
    state = scenario.reduce(state, step.action);
    step.assert(state);
  }
  return state;
}
