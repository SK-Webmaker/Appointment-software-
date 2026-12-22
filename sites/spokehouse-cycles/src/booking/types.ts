/**
 * The booking flow, described as data. Each site lists its steps in
 * site.config.ts (FLOW); the sheet, the floating bar and the tests all read
 * the same list, so a site changes its booking by editing that one array.
 */
export type Option = {
  readonly id: string;
  readonly label: string;
  /** a line under the label */
  readonly note?: string;
  /** right-hand detail: a price, a duration, availability */
  readonly meta?: string;
};

export type Group = {
  /** the key the choice is saved under (picks[key]) */
  readonly key: string;
  readonly label: string;
  /** 1 = full-width rows, 2 = cards, 3–4 = compact chips */
  readonly columns?: 1 | 2 | 3 | 4;
  readonly options: readonly Option[];
};

export type FlowStep =
  | {
      readonly kind: "choose";
      readonly id: string;
      readonly label: string;
      readonly title: string;
      readonly intro?: string;
      readonly groups: readonly Group[];
    }
  | {
      readonly kind: "when";
      readonly id: string;
      readonly label: string;
      readonly title: string;
      readonly intro?: string;
    }
  | {
      readonly kind: "details";
      readonly id: string;
      readonly label: string;
      readonly title: string;
      readonly intro?: string;
      readonly notes?: { readonly label: string; readonly placeholder: string };
      /** ask for an email as well as a phone number */
      readonly email?: boolean;
      /** ask which suburb the job is in (optional for the visitor) */
      readonly suburb?: boolean;
    };

/** Every choice group in the flow, flattened. */
export const groupsOf = (flow: readonly FlowStep[]) =>
  flow.flatMap((s) => (s.kind === "choose" ? s.groups : []));

/** The label of the option chosen for a key, if any. */
export const pickLabel = (flow: readonly FlowStep[], key: string, id: string | undefined) =>
  id ? groupsOf(flow).find((g) => g.key === key)?.options.find((o) => o.id === id)?.label : undefined;
