import type { Answer, Answers, MaterialItem, Question, Template } from "./materialSignoffApi";

function stableValue(value: unknown): string {
  return JSON.stringify(value, (_key, entry: unknown) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) return entry;
    return Object.fromEntries(Object.entries(entry).sort(([left], [right]) => left.localeCompare(right)));
  });
}

function answerKey(answer: Answer) {
  return stableValue(Array.isArray(answer) ? [...answer].sort() : answer);
}

export function submittedDesignerGroups(items: MaterialItem[], itemKeys: readonly string[]) {
  const members = new Set(itemKeys);
  const responses = new Map<string, { question: Question; value: Answer; items: MaterialItem[] }>();
  for (const item of items) {
    if (!members.has(item.key)) continue;
    const template = item.templates?.designer;
    const answers = item.answers?.designer;
    if (!template || !answers) continue;
    for (const question of template.questions) {
      const value = answers[question.id];
      if (question.stage !== "designer" || value === undefined) continue;
      const options = question.options?.filter(option =>
        Array.isArray(value) ? value.some(entry => entry === option.value) : value === option.value);
      const key = stableValue({ id: question.id, label: question.label, source: question.source, options, type: question.type, answer: answerKey(value) });
      const response = responses.get(key) ?? { question, value, items: [] };
      response.items.push(item);
      responses.set(key, response);
    }
  }
  const groups = new Map<string, { key: string; items: MaterialItem[]; template: Template; answers: Answers }>();
  for (const response of responses.values()) {
    const key = stableValue(response.items.map(item => item.key).sort());
    const group = groups.get(key) ?? { key, items: response.items,
      template: { id: "submitted-designer-checklist", version: 1, questions: [] }, answers: {} };
    group.template.questions.push(response.question);
    group.answers[response.question.id] = response.value;
    groups.set(key, group);
  }
  return [...groups.values()];
}
