// lib/faculties.ts — the faculty choices on a student's profile, per school.
// A school without its own list yet gets the general one.
import { UniversityId } from "./universities";

const GENERAL = [
  "Agriculture",
  "Arts",
  "Basic Medical Sciences",
  "Business / Management Sciences",
  "Education",
  "Engineering / Technology",
  "Environmental Sciences",
  "Law",
  "Medicine",
  "Pharmacy",
  "Sciences",
  "Social Sciences",
];

const BY_UNI: Partial<Record<UniversityId, string[]>> = {
  unilag: [
    "Engineering",
    "Science",
    "Arts",
    "Law",
    "Education",
    "Business Admin.",
    "Social Sciences",
    "Medicine (CMS)",
    "Pharmacy",
    "Environmental",
    "Dental Sciences",
    "Nursing",
  ],
  // University of Ibadan's 17 faculties.
  ui: [
    "Agriculture",
    "Arts",
    "Basic Medical Sciences",
    "Clinical Sciences",
    "Dentistry",
    "Economics and Management Sciences",
    "Education",
    "Environmental Design and Management",
    "Law",
    "Multidisciplinary Studies",
    "Pharmacy",
    "Public Health",
    "Renewable Natural Resources",
    "Science",
    "Social Sciences",
    "Technology",
    "Veterinary Medicine",
  ],
};

export function facultiesFor(id: UniversityId): string[] {
  return BY_UNI[id] || GENERAL;
}