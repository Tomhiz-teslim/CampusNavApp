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
  // Olabisi Onabanjo University (all campuses).
  oou: [
    "Administration and Management Sciences",
    "Agricultural Management and Rural Development",
    "Agricultural Production and Renewable Resources",
    "Arts",
    "Basic Clinical Sciences",
    "Clinical Sciences",
    "Education",
    "Engineering",
    "Environmental Studies",
    "Law",
    "Pharmacy",
    "Science",
    "Social Sciences",
  ],
  // University of Ilorin.
  unilorin: [
    "Agriculture",
    "Arts",
    "Basic Clinical Sciences",
    "Basic Medical Sciences",
    "Clinical Sciences",
    "Communication and Information Sciences",
    "Education",
    "Engineering and Technology",
    "Environmental Sciences",
    "Law",
    "Life Sciences",
    "Management Sciences",
    "Pharmaceutical Sciences",
    "Physical Sciences",
    "Social Sciences",
    "Veterinary Medicine",
  ],
  // Babcock University (schools and college).
  babcock: [
    "Health and Medical Sciences (BSC College)",
    "Computing and Engineering Sciences",
    "Education and Humanities",
    "Law and Security Studies",
    "Management Sciences",
    "Nursing Sciences",
    "Public and Allied Health",
    "Science and Technology",
    "Social Sciences (Veronica Adeleke)",
  ],
  // University of Benin.
  uniben: [
    "Agriculture",
    "Arts",
    "Basic Medical Sciences",
    "Dentistry",
    "Education",
    "Engineering",
    "Environmental Sciences",
    "Law",
    "Life Sciences",
    "Management Sciences",
    "Medicine",
    "Pharmacy",
    "Physical Sciences",
    "Social Sciences",
    "Veterinary Medicine",
  ],
};

export function facultiesFor(id: UniversityId): string[] {
  return BY_UNI[id] || GENERAL;
}