import type { AgendaEvent, TaskItem } from "@/lib/types";

function createSeed(input: string) {
  let seed = 0;
  for (const character of input) {
    seed = (seed * 31 + character.charCodeAt(0)) % 2147483647;
  }
  return seed;
}

export function buildMockAgenda(dayKey: string): AgendaEvent[] {
  const seed = createSeed(dayKey);

  const firstStartHour = 8 + (seed % 2);
  const middayStartHour = 11 + (seed % 3);
  const lateStartHour = 15 + (seed % 2);

  return [
    {
      id: `${dayKey}-standup`,
      title: "Studio sync and priorities",
      start: `${firstStartHour.toString().padStart(2, "0")}:30`,
      end: `${(firstStartHour + 1).toString().padStart(2, "0")}:00`,
      location: "Workshop table",
    },
    {
      id: `${dayKey}-deep-work`,
      title: "Build focus block",
      start: `${middayStartHour.toString().padStart(2, "0")}:00`,
      end: `${(middayStartHour + 2).toString().padStart(2, "0")}:30`,
      location: "Desk",
    },
    {
      id: `${dayKey}-review`,
      title: "Design review with notes",
      start: `${lateStartHour.toString().padStart(2, "0")}:15`,
      end: `${(lateStartHour + 1).toString().padStart(2, "0")}:00`,
      location: "North conference room",
    },
  ];
}

export function buildMockTasks(dayKey: string): TaskItem[] {
  const seed = createSeed(`${dayKey}-tasks`);
  const dayOffset = (seed % 3) + 1;

  return [
    {
      id: `${dayKey}-task-1`,
      title: "Review deployment checklist",
      dueLabel: `Due in ${dayOffset} day${dayOffset === 1 ? "" : "s"}`,
    },
    {
      id: `${dayKey}-task-2`,
      title: "Tidy image cache retention",
      dueLabel: "No hard due date",
    },
    {
      id: `${dayKey}-task-3`,
      title: "Queue tomorrow's reading list",
      dueLabel: "Tonight",
    },
  ];
}
