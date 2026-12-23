import type { ChatApp } from "@/components/chat/Face";

export type Person = {
  id: string;
  name: string;
  photo: string;
  app: ChatApp;
  currency: "USD" | "EUR";
  /** how Penny starts the sentence about what they get */
  they: "She gets" | "He gets" | "They get";
};

/** The people in the demo. Everyone here is made up. */
export const PEOPLE: Person[] = [
  { id: "maya", name: "Maya", photo: "/people/maya.jpg", app: "telegram", currency: "EUR", they: "She gets" },
  { id: "dad", name: "Dad", photo: "/people/dad.jpg", app: "imessage", currency: "USD", they: "He gets" },
  { id: "sam", name: "Sam", photo: "/people/sam.jpg", app: "telegram", currency: "USD", they: "They get" },
  { id: "mei", name: "Mei", photo: "/people/mei.jpg", app: "imessage", currency: "USD", they: "They get" },
  { id: "ravi", name: "Ravi", photo: "/people/ravi.jpg", app: "telegram", currency: "EUR", they: "They get" },
  { id: "ana", name: "Ana", photo: "/people/ana.jpg", app: "telegram", currency: "EUR", they: "They get" },
];

export const ME = { name: "Leo", photo: "/people/leo.jpg", app: "imessage" as ChatApp };

export const personById = (id: string) => PEOPLE.find((p) => p.id === id);
