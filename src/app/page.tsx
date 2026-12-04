"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { addDoc, collection, deleteDoc, doc, getDoc, getDocs, onSnapshot, query, serverTimestamp, updateDoc, where, writeBatch } from "firebase/firestore";
import { onAuthStateChanged, signInWithEmailAndPassword, signOut, User } from "firebase/auth";
import { ArrowDown, ArrowRight, CalendarDays, Check, Clock3, LogIn, LogOut, MapPin, Pencil, Plus, ShieldCheck, Sparkles, Trash2, Users, X } from "lucide-react";
import { auth, db } from "@/lib/firebase";

type Program = { id: string; name: string; dates: string; time: string; venue: string; invitation: string };
type Guest = { id: string; programId: string; firstName: string; middleName: string; lastName: string; age: number; gender: "Male" | "Female"; foodAllergy: string; reservationId: string; approved?: boolean };
type PublicGuest = { id: string; name: string; gender: "Male" | "Female"; programId?: string };
type ProgramForm = Omit<Program, "id">;
type GuestForm = Omit<Guest, "id" | "reservationId">;
type DeleteConfirmation = { kind: "guest"; guest: Guest } | { kind: "program"; program: Program };
const fullName = (guest: Pick<Guest, "firstName" | "middleName" | "lastName">) => [guest.firstName, guest.middleName, guest.lastName].map((part) => part.trim()).filter(Boolean).join(" ");
async function nameKey(guest: Pick<Guest, "firstName" | "middleName" | "lastName">) {
  return `${guest.firstName}|${guest.middleName}|${guest.lastName}`;
}
function errorText(error: unknown) {
  const code = (error as { code?: string })?.code;
  if (code === "permission-denied") return "Name already registered, or this account is not authorized.";
  if (code === "auth/invalid-credential") return "Email or password is incorrect.";
  return "Something went wrong. Check Firebase setup and try again.";
}

export default function Home() {
  const [programs, setPrograms] = useState<Program[]>([]);
  const [guests, setGuests] = useState<Guest[]>([]);
  const [directory, setDirectory] = useState<PublicGuest[]>([]);
  const [admin, setAdmin] = useState<User | null>(null);
  const [view, setView] = useState<"home" | "programs" | "attendees">("home");
  const [dialog, setDialog] = useState<"login" | "register" | "public-guests" | "program" | "guest" | null>(null);
  const [activeProgram, setActiveProgram] = useState<Program | null>(null);
  const [editProgram, setEditProgram] = useState<Program | null>(null);
  const [editGuest, setEditGuest] = useState<Guest | null>(null);
  const [filterProgram, setFilterProgram] = useState("all");
  const [directoryProgramFilter, setDirectoryProgramFilter] = useState("all");
  const [genderFilter, setGenderFilter] = useState("all");
  const [allergy, setAllergy] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState<DeleteConfirmation | null>(null);

  async function loadPrograms() {
    const result = await getDocs(collection(db, "programs"));
    setPrograms(result.docs.map((item) => ({ id: item.id, ...item.data() }) as Program).sort((a, b) => a.dates.localeCompare(b.dates)));
  }
  async function loadGuests(): Promise<Guest[]> {
    const result = await getDocs(collection(db, "attendees"));
    const loadedGuests = result.docs.map((item) => ({ id: item.id, ...item.data() }) as Guest);
    setGuests(loadedGuests);
    return loadedGuests;
  }
  async function loadDirectory() {
    const result = await getDocs(query(collection(db, "attendeeDirectory"), where("approved", "==", true)));
    setDirectory(result.docs.map((item) => ({ id: item.id, ...item.data() }) as PublicGuest).sort((a, b) => a.name.localeCompare(b.name)));
  }
  async function syncPublicDirectoryPrograms(approvedGuests: Guest[]) {
    const result = await getDocs(query(collection(db, "attendeeDirectory"), where("approved", "==", true)));
    const currentPrograms = new Map(result.docs.map((item) => [item.id, item.data().programId] as const));
    const guestsToSync = approvedGuests.filter((guest) => guest.approved === true && guest.programId && currentPrograms.get(guest.id) !== guest.programId);
    for (let index = 0; index < guestsToSync.length; index += 500) {
      const batch = writeBatch(db);
      guestsToSync.slice(index, index + 500).forEach((guest) => {
        batch.set(doc(db, "attendeeDirectory", guest.id), { name: fullName(guest), gender: guest.gender, programId: guest.programId, approved: true });
      });
      await batch.commit();
    }
  }
  useEffect(() => {
    const stopPrograms = onSnapshot(collection(db, "programs"), (result) => {
      setPrograms(result.docs.map((item) => ({ id: item.id, ...item.data() }) as Program).sort((a, b) => a.dates.localeCompare(b.dates)));
    }, () => setNotice("Programs are unavailable. Check Firebase configuration."));
    const stopDirectory = onSnapshot(query(collection(db, "attendeeDirectory"), where("approved", "==", true)), (result) => {
      setDirectory(result.docs.map((item) => ({ id: item.id, ...item.data() }) as PublicGuest).sort((a, b) => a.name.localeCompare(b.name)));
    }, () => setNotice("Attendee list is unavailable. Check Firestore rules."));
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) { setAdmin(null); setView("home"); return; }
      try {
        if (!(await getDoc(doc(db, "admins", user.uid))).exists()) { await signOut(auth); setError("This account has not been granted administrator access."); return; }
        setAdmin(user); setView("programs");
        const [, loadedGuests] = await Promise.all([loadPrograms(), loadGuests()]);
        try { await syncPublicDirectoryPrograms(loadedGuests); }
        catch { setNotice("Could not update attendee program filters. Check Firestore rules."); }
      } catch { setNotice("Could not verify admin access. Check Firebase setup."); }
    });
    return () => { stopPrograms(); stopDirectory(); unsubscribe(); };
  }, []);
  const filteredGuests = useMemo(() => guests.filter((guest) => filterProgram === "all" || guest.programId === filterProgram).sort((a, b) => Number(a.approved === true) - Number(b.approved === true) || fullName(a).localeCompare(fullName(b))), [guests, filterProgram]);
  const approvedGuests = guests.filter((guest) => guest.approved === true);
  const publicDirectory = directory.filter((guest) =>
    (directoryProgramFilter === "all" || guest.programId === directoryProgramFilter) &&
    (genderFilter === "all" || guest.gender === genderFilter)
  );
  const ageBands = [["1–4", (age: number) => age >= 1 && age <= 4], ["5–8", (age: number) => age >= 5 && age <= 8], ["9–12", (age: number) => age >= 9 && age <= 12], ["12–14", (age: number) => age >= 12 && age <= 14], ["15–17", (age: number) => age >= 15 && age <= 17]] as const;

  async function submitRegistration(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!activeProgram) return;
    if (!programs.some((program) => program.id === activeProgram.id)) { setError("This program is no longer available. Reload the page and choose an open program."); return; }
    setBusy(true); setError(""); const form = new FormData(event.currentTarget);
    const guest = { firstName: String(form.get("firstName")).trim(), middleName: String(form.get("middleName")).trim(), lastName: String(form.get("lastName")).trim(), age: Number(form.get("age")), gender: String(form.get("gender")) as "Male" | "Female", foodAllergy: allergy === "Yes" ? String(form.get("foodAllergy")).trim() : "No", programId: activeProgram.id };
    try {
      const key = await nameKey(guest); const attendee = doc(collection(db, "attendees")); const batch = writeBatch(db);
      batch.set(doc(db, "nameReservations", key), { attendeeId: attendee.id, nameKey: key, createdAt: serverTimestamp() });
      batch.set(attendee, { ...guest, reservationId: key, approved: false, createdAt: serverTimestamp() });
      await batch.commit(); setSubmitted(true);
    } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(""); const form = new FormData(event.currentTarget);
    try {
      const credential = await signInWithEmailAndPassword(auth, String(form.get("email")), String(form.get("password")));
      if (!(await getDoc(doc(db, "admins", credential.user.uid))).exists()) {
        await signOut(auth);
        setError("This account has not been granted administrator access.");
        return;
      }
      setDialog(null);
    } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function saveProgram(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const data: ProgramForm = { name: String(form.get("name")).trim(), dates: String(form.get("dates")).trim(), time: String(form.get("time")).trim(), venue: String(form.get("venue")).trim(), invitation: String(form.get("invitation")).trim() };
    setBusy(true); try { if (editProgram) await updateDoc(doc(db, "programs", editProgram.id), data); else await addDoc(collection(db, "programs"), data); await loadPrograms(); setDialog(null); setNotice("Program saved."); } catch (reason) { setError(errorText(reason)); } finally { setBusy(false); }
  }
  async function saveGuest(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const data: GuestForm = { firstName: String(form.get("firstName")).trim(), middleName: String(form.get("middleName")).trim(), lastName: String(form.get("lastName")).trim(), age: Number(form.get("age")), gender: String(form.get("gender")) as "Male" | "Female", foodAllergy: String(form.get("foodAllergy")).trim() || "No", programId: String(form.get("programId")) };
    setBusy(true); setError("");
    try {
      if (editGuest) {
        const key = await nameKey(data); const batch = writeBatch(db);
        if (key !== editGuest.reservationId) { const occupied = await getDoc(doc(db, "nameReservations", key)); if (occupied.exists()) throw new Error("Name already registered."); batch.delete(doc(db, "nameReservations", editGuest.reservationId)); batch.set(doc(db, "nameReservations", key), { attendeeId: editGuest.id, nameKey: key }); }
        batch.update(doc(db, "attendees", editGuest.id), { ...data, reservationId: key, approved: editGuest.approved === true });
        if (editGuest.approved === true) batch.set(doc(db, "attendeeDirectory", editGuest.id), { name: fullName(data), gender: data.gender, programId: data.programId, approved: true });
        else batch.delete(doc(db, "attendeeDirectory", editGuest.id));
        await batch.commit();
      } else {
        const key = await nameKey(data); const attendee = doc(collection(db, "attendees")); const batch = writeBatch(db);
        batch.set(doc(db, "nameReservations", key), { attendeeId: attendee.id, nameKey: key });
        batch.set(attendee, { ...data, reservationId: key, approved: false, createdAt: serverTimestamp() });
        await batch.commit();
      }
      await Promise.all([loadGuests(), loadDirectory()]); setDialog(null); setNotice("Attendee saved.");
    } catch (reason) { setError(reason instanceof Error && reason.message === "Name already registered." ? reason.message : errorText(reason)); } finally { setBusy(false); }
  }
  async function setGuestApproval(guest: Guest, approved: boolean) {
    setBusy(true);
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, "attendees", guest.id), { approved });
      if (approved) batch.set(doc(db, "attendeeDirectory", guest.id), { name: fullName(guest), gender: guest.gender, programId: guest.programId, approved: true });
      else batch.delete(doc(db, "attendeeDirectory", guest.id));
      await batch.commit();
      await Promise.all([loadGuests(), loadDirectory()]);
      setNotice(approved ? `${fullName(guest)} approved.` : `${fullName(guest)} disapproved.`);
    } catch (reason) { setNotice(errorText(reason)); } finally { setBusy(false); }
  }
  function removeGuest(guest: Guest) { setDeleteConfirmation({ kind: "guest", guest }); }
  function removeProgram(program: Program) { setDeleteConfirmation({ kind: "program", program }); }
  async function confirmDelete() {
    if (!deleteConfirmation || busy) return;
    const target = deleteConfirmation;
    setBusy(true);
    try {
      if (target.kind === "guest") {
        const batch = writeBatch(db);
        batch.delete(doc(db, "attendees", target.guest.id));
        batch.delete(doc(db, "attendeeDirectory", target.guest.id));
        if (target.guest.reservationId) batch.delete(doc(db, "nameReservations", target.guest.reservationId));
        await batch.commit();
        await Promise.all([loadGuests(), loadDirectory()]);
      } else {
        await deleteDoc(doc(db, "programs", target.program.id));
        await loadPrograms();
      }
      setDeleteConfirmation(null);
    } catch (reason) { setNotice(errorText(reason)); } finally { setBusy(false); }
  }
  function show(next: typeof dialog) { setError(""); setDialog(next); }
  function closeDialog() { setDialog(null); setSubmitted(false); setError(""); setAllergy(""); }

  return <main className="site-shell">
    <header className="topbar"><button className="brand" onClick={() => setView(admin ? "programs" : "home")}><span className="brand-mark"><Sparkles size={19}/></span><span>FOD <b>CHILDREN</b><small>PARTY DAY</small></span></button>
      {admin ? <nav className="admin-nav"><button className={view === "programs" ? "active" : ""} onClick={() => setView("programs")}>Program</button><button className={view === "attendees" ? "active" : ""} onClick={() => setView("attendees")}>Attendees <span className="nav-count">{guests.length}</span></button><button onClick={() => void signOut(auth)}><LogOut size={15}/> Logout</button></nav> : <nav className="public-nav"><a href="#programs">Programs <ArrowDown size={14}/></a><button onClick={() => { setDirectoryProgramFilter("all"); setGenderFilter("all"); show("public-guests"); }}><Users size={15}/> Attendees</button><button onClick={() => show("login")}><LogIn size={15}/> Admin login</button></nav>}
    </header>
    {notice && <div className="notice" role="status">{notice}<button onClick={() => setNotice("")} aria-label="Dismiss"><X size={15}/></button></div>}
    {!admin ? <><section className="hero"><div className="hero-copy"><p className="eyebrow"><i/> A DAY MADE FOR EVERY KID</p><h1>Big joy.<br/><span>Little moments.</span></h1><p className="hero-description">A day of games, good food, and new friends. Find your program and save a spot for your child.</p><a className="button button-dark" href="#programs">Explore programs <ArrowRight size={17}/></a><div className="hero-stamp">GOOD<br/>TIMES <Sparkles size={17}/></div></div><div className="hero-art"><div className="sunburst"/><div className="party-banner">LET’S PLAY!</div><div className="cake"><i/><b/><em/><strong/></div><span className="party-balloon one"/><span className="party-balloon two"/><span className="hero-spark">✳</span><div className="hero-caption">MAKE A LITTLE<br/>NOISE ↗</div></div><small className="hero-index">01 / 03</small></section>
      <section className="program-section" id="programs"><div className="section-heading"><div><p className="eyebrow">COME JOIN US</p><h2>Pick your <span>party.</span></h2></div><p>Good people, great games,<br/>and room for one more.</p></div>{programs.length ? <div className="program-grid">{programs.map((program, index) => <article className={`program-card color-${index % 3}`} key={program.id}><div className="card-top"><small>PROGRAM / {String(index + 1).padStart(2, "0")}</small><Sparkles size={18}/></div><h3>{program.name}</h3>{program.invitation && <p className="invitation">{program.invitation}</p>}<div className="program-meta"><span><CalendarDays size={15}/>{program.dates || "Date to be announced"}</span><span><Clock3 size={15}/>{program.time || "Time to be announced"}</span><span><MapPin size={15}/>{program.venue || "Venue to be announced"}</span></div><button className="button button-dark" onClick={() => { setActiveProgram(program); setAllergy(""); setSubmitted(false); show("register"); }}>Register Here <ArrowRight size={16}/></button></article>)}</div> : <div className="empty">No programs are open just yet. Check back soon.</div>}<div className="program-footer"><span>ALL AGES, ALL SMILES</span><span>FOD CHILDREN PARTY ✳</span></div></section><footer className="footer"><span>FOD CHILDREN PARTY</span><span>MADE FOR A DAY TO REMEMBER <Sparkles size={14}/></span></footer></> : <section className="admin-area"><div className="admin-heading"><div><p className="eyebrow"><i/> EVENT CONTROL / {new Date().getFullYear()}</p><h1>{view === "programs" ? <>Keep the <span>good stuff</span> moving.</> : <>Every guest is <span>the guest.</span></>}</h1></div><div className="admin-user">{admin.email}</div></div>
      {view === "programs" ? <><div className="stats-grid"><article className="stat dark"><small>APPROVED ATTENDEES</small><strong>{approvedGuests.length}</strong><span><Users size={14}/> Across all programs</span></article><article className="stat yellow"><small>BOYS / MALE</small><strong>{approvedGuests.filter((guest) => guest.gender === "Male").length}</strong><span>Approved guests</span></article><article className="stat coral"><small>GIRLS / FEMALE</small><strong>{approvedGuests.filter((guest) => guest.gender === "Female").length}</strong><span>Approved guests</span></article></div><div className="dashboard-title"><div><p className="eyebrow">GUEST SNAPSHOT</p><h2>Age groups</h2></div></div><div className="age-grid">{ageBands.map(([label, test]) => {
        const guestsInAgeBand = approvedGuests.filter((guest) => test(guest.age));
        const boys = guestsInAgeBand.filter((guest) => guest.gender === "Male").length;
        const girls = guestsInAgeBand.filter((guest) => guest.gender === "Female").length;
        return <div className="age-stat" key={label}>
          <span>{label} <small>YEARS</small></span>
          <b>{guestsInAgeBand.length}</b>
          <i/>
          <div className="age-gender-counts">
            <span><small>Boys</small><b>{boys}</b></span>
            <span><small>Girls</small><b>{girls}</b></span>
          </div>
        </div>;
      })}</div><div className="dashboard-title list-title"><div><p className="eyebrow">YOUR EVENTS</p><h2>Programs</h2></div><button className="button button-dark" onClick={() => { setEditProgram(null); show("program"); }}><Plus size={16}/> New program</button></div><div className="admin-list">{programs.map((program, i) => <article key={program.id}><small>{String(i + 1).padStart(2, "0")}</small><div><b>{program.name}</b><span>{program.dates} · {program.time}</span></div><span className="venue"><MapPin size={14}/>{program.venue}</span><span>{guests.filter((g) => g.programId === program.id && g.approved).length} guests</span><div className="actions"><button className="icon" title="Edit program" onClick={() => { setEditProgram(program); show("program"); }}><Pencil size={15}/></button><button className="icon" title="Delete program" onClick={() => void removeProgram(program)}><Trash2 size={15}/></button></div></article>)}</div></> : <><div className="attendee-toolbar"><div><p className="eyebrow">THE GUEST LIST</p><h2>{filteredGuests.length} attendee{filteredGuests.length === 1 ? "" : "s"}</h2></div><div className="toolbar"><select value={filterProgram} onChange={(e) => setFilterProgram(e.target.value)}><option value="all">All programs</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select><button className="button button-dark" onClick={() => { setEditGuest(null); show("guest"); }}><Plus size={16}/> Add attendee</button></div></div><div className="table-wrap"><table><thead><tr><th>NAME <ArrowDown size={12}/></th><th>AGE</th><th>GENDER</th><th>FOOD ALLERGY</th><th>STATUS</th><th>ACTIONS</th></tr></thead><tbody>{filteredGuests.map((guest) => <tr key={guest.id}><td><b>{fullName(guest)}</b></td><td>{guest.age}</td><td><span className={`gender ${guest.gender.toLowerCase()}`}>{guest.gender}</span></td><td>{guest.foodAllergy === "No" ? "None noted" : guest.foodAllergy}</td><td><span className={`approval-status ${guest.approved === true ? "approved" : "pending"}`}>{guest.approved === true ? "Approved" : "Pending"}</span></td><td><div className="actions"><button className="approval-action" disabled={busy} title={guest.approved === true ? "Disapprove attendee" : "Approve attendee"} onClick={() => void setGuestApproval(guest, guest.approved !== true)}>{guest.approved === true ? "Disapprove" : "Approve"}</button><button className="icon" title="Edit attendee" aria-label="Edit attendee" onClick={() => { setEditGuest(guest); show("guest"); }}><Pencil size={15}/></button><button className="icon" title="Remove attendee" aria-label="Remove attendee" onClick={() => void removeGuest(guest)}><Trash2 size={15}/></button></div></td></tr>)}</tbody></table>{!filteredGuests.length && <div className="empty">No attendees in this view yet.</div>}</div></>}<footer className="admin-footer"><span>FOD CHILDREN PARTY / ADMIN</span><span><ShieldCheck size={14}/> PRIVATE EVENT DATA</span></footer></section>}
    {dialog && <div className="backdrop" role="presentation" onMouseDown={(e) => { if (e.target === e.currentTarget) closeDialog(); }}><section className={`dialog ${dialog === "public-guests" ? "directory-dialog" : ""}`} role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-head"><div><p className="eyebrow">{dialog === "public-guests" ? "MEET THE PARTY" : dialog === "login" ? "FOD TEAM / SECURE ACCESS" : dialog === "register" ? "SAVE A SPOT" : "EVENT DETAILS"}</p><h2 id="dialog-title">{dialog === "public-guests" ? <>Who’s <span>coming?</span></> : dialog === "login" ? <>Hello, <span>organizer.</span></> : dialog === "register" ? submitted ? <>You’re on <span>the list.</span></> : <>Let’s get <span>you in.</span></> : dialog === "program" ? editProgram ? "Edit program" : "New program" : editGuest ? "Edit attendee" : "Add attendee"}</h2></div><button className="icon" onClick={closeDialog} aria-label="Close"><X size={20}/></button></div>
      {dialog === "public-guests" ? <><div className="directory-toolbar"><span>{publicDirectory.length} guest{publicDirectory.length === 1 ? "" : "s"}</span><div className="directory-filters"><label>FILTER PROGRAM<select value={directoryProgramFilter} onChange={(e) => setDirectoryProgramFilter(e.target.value)}><option value="all">All programs</option>{programs.map((program) => <option key={program.id} value={program.id}>{program.name}</option>)}</select></label><label>FILTER GENDER<select value={genderFilter} onChange={(e) => setGenderFilter(e.target.value)}><option value="all">All genders</option><option>Male</option><option>Female</option></select></label></div></div><div className="public-table"><table><thead><tr><th>NAME</th><th>GENDER</th></tr></thead><tbody>{publicDirectory.map((guest) => <tr key={guest.id}><td>{guest.name}</td><td>{guest.gender}</td></tr>)}</tbody></table>{!publicDirectory.length && <div className="empty">No attendees to show yet.</div>}</div><p className="directory-note">Names, gender, and program are visible to visitors. Other registration details remain private.</p></> : dialog === "register" ? submitted ? <div className="success"><span><Check size={27}/></span><p>Registration received for {activeProgram?.dates}. It is awaiting admin approval before appearing in the attendee list.</p><button className="button button-dark" onClick={closeDialog}>Done <ArrowRight size={15}/></button></div> : <><p className="dialog-sub">Registering for <b>{activeProgram?.name}</b></p><form className="form" onSubmit={submitRegistration}><div className="form-row three"><label>First name<input name="firstName" autoComplete="given-name" required maxLength={70}/></label><label>Middle name<input name="middleName" autoComplete="additional-name" maxLength={70}/></label><label>Last name<input name="lastName" autoComplete="family-name" required maxLength={70}/></label></div><div className="form-row three"><label>Age<input name="age" type="number" min="1" max="17" placeholder="Enter age" required/></label><label>Gender<select name="gender" defaultValue="" required><option value="" disabled>Select gender</option><option>Male</option><option>Female</option></select></label><label>Food allergy<select value={allergy} onChange={(e) => setAllergy(e.target.value)} required><option value="" disabled>Select food allergy</option><option>No</option><option>Yes</option></select></label></div>{allergy === "Yes" && <label>Food allergy details<input name="foodAllergy" required maxLength={250} placeholder="e.g. peanuts, dairy"/></label>}{error && <p className="error">{error}</p>}<button className="button button-dark submit" disabled={busy}>{busy ? "Sending…" : "Submit registration"}<ArrowRight size={16}/></button><small className="privacy">Your information is only used to organize this event.</small></form></> : dialog === "login" ? <form className="form" onSubmit={submitLogin}><label>Email<input name="email" type="email" placeholder="admin@gmail.com" autoComplete="username" required/></label><label>Password<input name="password" type="password" autoComplete="current-password" required/></label>{error && <p className="error">{error}</p>}<button className="button button-dark submit" disabled={busy}>{busy ? "Signing in..." : "Sign in"}<ArrowRight size={16}/></button><p className="setup-note">Admin access must be enabled in Firebase Authentication and the Firestore admins collection.</p></form> : dialog === "program" ? <form className="form" onSubmit={saveProgram}><label>Program name<input name="name" required maxLength={100} defaultValue={editProgram?.name}/></label><div className="form-row two"><label>Inclusive dates<input name="dates" required placeholder="Dec 14–15, 2026" defaultValue={editProgram?.dates}/></label><label>Inclusive time<input name="time" required placeholder="9 AM–3 PM" defaultValue={editProgram?.time}/></label></div><label>Venue<input name="venue" required defaultValue={editProgram?.venue}/></label><label>Invitation<textarea name="invitation" rows={3} defaultValue={editProgram?.invitation}/></label>{error && <p className="error">{error}</p>}<button className="button button-dark submit" disabled={busy}>Save program <Check size={16}/></button></form> : <form className="form" onSubmit={saveGuest}><label>Program<select name="programId" required defaultValue={editGuest?.programId ?? ""}><option value="" disabled>Select a program</option>{programs.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div className="form-row three"><label>First name<input name="firstName" required defaultValue={editGuest?.firstName}/></label><label>Middle name<input name="middleName" defaultValue={editGuest?.middleName}/></label><label>Last name<input name="lastName" required defaultValue={editGuest?.lastName}/></label></div><div className="form-row three"><label>Age<input name="age" type="number" min="1" max="17" required defaultValue={editGuest?.age ?? 1}/></label><label>Gender<select name="gender" defaultValue={editGuest?.gender ?? "Male"}><option>Male</option><option>Female</option></select></label><label>Food allergy<input name="foodAllergy" defaultValue={editGuest?.foodAllergy ?? "No"}/></label></div>{error && <p className="error">{error}</p>}<button className="button button-dark submit" disabled={busy}>Save attendee <Check size={16}/></button></form>}</section></div>}
    {deleteConfirmation && <div className="backdrop delete-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDeleteConfirmation(null); }}><section className="dialog delete-dialog" role="alertdialog" aria-modal="true" aria-labelledby="delete-title" aria-describedby="delete-description" aria-busy={busy}><div className="dialog-head"><div><p className="eyebrow">CONFIRM DELETE</p><h2 id="delete-title">{deleteConfirmation.kind === "program" ? <>Delete <span>program?</span></> : <>Remove <span>attendee?</span></>}</h2></div><button className="icon" onClick={() => setDeleteConfirmation(null)} aria-label="Cancel delete" disabled={busy}><X size={20}/></button></div><p className="delete-copy" id="delete-description">{deleteConfirmation.kind === "program" ? <>Delete <b>{deleteConfirmation.program.name}</b>? Existing guest records will remain.</> : <>Remove <b>{fullName(deleteConfirmation.guest)}</b>? This also removes their directory entry and name reservation.</>}</p><div className="delete-actions"><button className="button delete-cancel" autoFocus onClick={() => setDeleteConfirmation(null)} disabled={busy}>Cancel</button><button className="button button-danger" onClick={() => void confirmDelete()} disabled={busy}><Trash2 size={15}/>{busy ? "Deleting…" : "Delete"}</button></div></section></div>}
  </main>;
}
