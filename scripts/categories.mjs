/**
 * One category per widget, on one axis: the job the widget does in the note.
 * Precedence when a widget could fit two: Layout > Automate > Learn > Navigate
 * > Track > Plan > Capture > Analyze > Display.
 */
export const CATEGORIES = [
  { name: "Plan", description: "Organises pending tasks and upcoming time." },
  { name: "Track", description: "Records repeated entries and shows history or progress." },
  { name: "Capture", description: "Puts information into the vault when you submit it." },
  { name: "Learn", description: "Drills you with questions, answers and scores." },
  { name: "Navigate", description: "Moves you through notes, headings and tags in the vault." },
  { name: "Analyze", description: "Derives a summary, chart or calculation from data you have." },
  { name: "Display", description: "Shows information or media as supplied." },
  { name: "Layout", description: "Arranges the note visually and adds no data." },
  { name: "Automate", description: "Reacts to vault events or schedules and acts on its own." }
];

export const CATEGORY_NAMES = CATEGORIES.map(category => category.name);
