// Set to false to remove all demo events
export const SHOW_DUMMY_EVENTS = false;

const isoIn = (days: number) => {
  const d = new Date(Date.now() + days * 86400000);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const mk = (
  n: number, name: string, category: string, description: string,
  days: number, time: string, locationName: string, latitude: number, longitude: number,
) => ({
  id: `demo_${n}`, name, category, description,
  date: isoIn(days), time, locationName, location: locationName,
  latitude, longitude, createdAt: 0,
});

export const DUMMY_EVENTS: any[] = [
  mk(1, "Freshers' Orientation Seminar", "Academic", "Registration, course advising and campus tour for new students.", 2, "9:00 AM", "Main Auditorium", 6.5190, 3.3925),
  mk(2, "Science Faculty Research Fair", "Academic", "Students showcase their research projects.", 3, "10:00 AM", "Faculty of Science", 6.5177, 3.3935),
  mk(3, "Inter-Faculty Football Finals", "Sports", "The big final of the inter-faculty tournament.", 4, "4:00 PM", "UNILAG Sports Centre", 6.5150, 3.3960),
  mk(4, "Engineering Innovation Showcase", "Workshop", "Demos of student-built robotics, solar and software projects.", 5, "11:00 AM", "Faculty of Engineering", 6.5183, 3.3948),
  mk(5, "Career Fair 2026", "Career", "Meet employers, drop your CV and join on-the-spot interviews.", 7, "10:00 AM", "Multipurpose Hall", 6.5168, 3.3942),
  mk(6, "Cultural Night", "Cultural", "Music, dance and food from across Nigeria.", 8, "6:00 PM", "Faculty of Arts", 6.5174, 3.3900),
  mk(7, "Free Health Screening", "Health", "Free blood pressure, BMI and general checks.", 9, "9:00 AM", "University Medical Centre", 6.5160, 3.3915),
  mk(8, "Law Moot Court Competition", "Academic", "Mock trial competition between law students.", 10, "12:00 PM", "Faculty of Law", 6.5187, 3.3910),
  mk(9, "Basketball 3x3 Tournament", "Sports", "Register a team of three and compete for the trophy.", 12, "3:00 PM", "Basketball Court", 6.5155, 3.3972),
  mk(10, "Campus Tech Meetup", "Workshop", "Talks and networking for developers, designers and founders.", 14, "2:00 PM", "Library Conference Room", 6.5172, 3.3920),
  mk(11, "Students' Union Town Hall", "Social", "Open forum with SUG executives on welfare and campus life.", 15, "5:00 PM", "Student Union Building (SUB)", 6.51695, 3.39095),
  mk(12, "Interfaith Praise & Prayer Night", "Religious", "An evening of worship and fellowship open to all.", 17, "7:00 PM", "University Chapel", 6.5195, 3.3940),
  mk(13, "Business Pitch Competition", "Career", "Student startups pitch to judges for seed prizes.", 20, "11:00 AM", "Faculty of Business Administration", 6.5180, 3.3965),
  mk(14, "Department Welcome Party", "Social", "A relaxed hangout with games and music.", -3, "4:00 PM", "Faculty of Social Sciences", 6.5165, 3.3890),
  mk(15, "Athletics Trials", "Sports", "Trials for the university athletics team.", -7, "8:00 AM", "UNILAG Sports Centre", 6.5150, 3.3960),
];