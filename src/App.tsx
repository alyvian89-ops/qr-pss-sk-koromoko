import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Html5Qrcode } from 'html5-qrcode';

type Page =
  | 'splash'
  | 'home'
  | 'loan-student'
  | 'loan-book'
  | 'loan-success'
  | 'return-book'
  | 'return-success'
  | 'check-book'
  | 'register-book'
  | 'register-success';

type Student = {
  id?: number;
  studentCode: string;
  fullName: string;
  shortName: string;
  className: string;
  status: string;
};

type Book = {
  id?: number;
  bookCode: string;
  title: string;
  author: string;
  collectionType: string;
  category: string;
  language: string;
  shelf: string;
  status: string;
  synopsis: string;
};

type LoanRecord = {
  id?: number;
  loanCode?: string;
  studentCode: string;
  borrowerName: string;
  borrowerShortName: string;
  className: string;
  bookCode: string;
  bookTitle?: string;
  loanDate: string;
  dueDate: string;
  returnDate: string | null;
  status: string;
  processedBy: string;
};

type BootstrapData = {
  books: Book[];
  students: Student[];
  loans: LoanRecord[];
};

type PendingAction = {
  id: string;
  action: 'createLoan' | 'returnLoan' | 'addBook';
  payload: Record<string, unknown>;
  createdAt: string;
};

type ScanMode = 'student' | 'loan-book' | 'return-book' | 'check-book' | null;



const API_CONFIG = {
  WEB_APP_URL: 'https://script.google.com/macros/s/AKfycby6LqoA_4wVtjhUpuWt435MopQ35EImo2-sled6x3_-NRBW54Pox9xwbFuU9YeWv6cnNg/exec',
  API_KEY: 'SKKOROMOKO-QR-2026-RAHSIA',
};

const CACHE_KEYS = {
  students: 'qrpss_students_cache',
  books: 'qrpss_books_cache',
  loans: 'qrpss_loans_cache',
  queue: 'qrpss_pending_queue',
  lastSync: 'qrpss_last_sync',
};

const SCHOOL = {
  appName: 'QR PSS SK Koromoko',
  subtitle: 'Sistem Imbasan Pinjaman dan Pemulangan Buku',
  schoolName: 'Sekolah Kebangsaan Koromoko',
};

const SCANNER_REGION_ID = 'qr-reader-region';

function todayPlus(days = 0) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function getToday() {
  return new Date().toISOString().slice(0, 10);
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  return 'Ralat tidak diketahui.';
}

function readLocalJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeLocalJson<T>(key: string, value: T) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // abaikan
  }
}

function jsonpRequest<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  return new Promise((resolve, reject) => {
    const callbackName = '__qrpss_' + Date.now() + '_' + Math.random().toString(36).slice(2);
    const url = new URL(API_CONFIG.WEB_APP_URL);
    url.searchParams.set('action', action);
    url.searchParams.set('apiKey', API_CONFIG.API_KEY);
    url.searchParams.set('callback', callbackName);
    url.searchParams.set('_', String(Date.now()));
    if (Object.keys(payload).length > 0) url.searchParams.set('payload', JSON.stringify(payload));

    const script = document.createElement('script');
    const globalWindow = window as unknown as Window & { [key: string]: unknown };

    const cleanup = () => {
      window.clearTimeout(timeoutId);
      if (script.parentNode) script.parentNode.removeChild(script);
      try {
        delete globalWindow[callbackName];
      } catch {
        globalWindow[callbackName] = undefined;
      }
    };

    const timeoutId = window.setTimeout(() => {
      cleanup();
      reject(new Error('Timeout semasa mendapatkan data daripada Google Sheets.'));
    }, 20000);

    globalWindow[callbackName] = (response: { ok: boolean; data?: T; error?: string }) => {
      cleanup();
      if (!response || !response.ok) {
        reject(new Error(response?.error || 'Ralat API.'));
        return;
      }
      resolve(response.data as T);
    };

    script.onerror = () => {
      cleanup();
      reject(new Error('Gagal memuatkan JSONP daripada Apps Script.'));
    };

    script.src = url.toString();
    script.async = true;
    (document.head || document.body || document.documentElement).appendChild(script);
  });
}

const styles = {
  app: { minHeight: '100vh', background: '#eef2f7', fontFamily: 'Arial, sans-serif', color: '#1e293b', padding: '20px 12px 110px' } as React.CSSProperties,
  phone: { maxWidth: 430, margin: '0 auto' } as React.CSSProperties,
  shell: { background: '#ffffff', borderRadius: 28, overflow: 'hidden', boxShadow: '0 8px 30px rgba(15,23,42,0.08)', border: '1px solid #dbe3ef' } as React.CSSProperties,
  header: { background: 'linear-gradient(135deg, #0f172a 0%, #163e8f 60%, #2458c6 100%)', color: '#ffffff', padding: 20 } as React.CSSProperties,
  headerTop: { fontSize: 12, letterSpacing: 3, textTransform: 'uppercase', opacity: 0.85, fontWeight: 700 } as React.CSSProperties,
  title: { margin: '10px 0 0', fontSize: 30, lineHeight: 1.1, fontWeight: 800 } as React.CSSProperties,
  subtitle: { margin: '10px 0 0', fontSize: 14, lineHeight: 1.6, opacity: 0.95 } as React.CSSProperties,
  body: { padding: 18 } as React.CSSProperties,
  heroLogo: { width: 96, height: 96, borderRadius: 28, background: '#ffffff', display: 'grid', placeItems: 'center', margin: '0 auto 18px', boxShadow: '0 8px 24px rgba(15,23,42,0.14)', fontWeight: 900, fontSize: 28, color: '#163e8f' } as React.CSSProperties,
  center: { textAlign: 'center' } as React.CSSProperties,
  section: { background: '#f8fafc', border: '1px solid #dbe3ef', borderRadius: 22, padding: 16, marginBottom: 14 } as React.CSSProperties,
  sectionTitle: { fontSize: 14, fontWeight: 800, marginBottom: 12, color: '#334155' } as React.CSSProperties,
  buttonPrimary: { width: '100%', border: 0, borderRadius: 18, background: '#1d4ed8', color: '#ffffff', padding: '14px 16px', fontSize: 15, fontWeight: 700, cursor: 'pointer' } as React.CSSProperties,
  buttonSecondary: { width: '100%', borderRadius: 18, background: '#ffffff', border: '1px solid #dbe3ef', color: '#334155', padding: '14px 16px', fontSize: 15, fontWeight: 700, cursor: 'pointer' } as React.CSSProperties,
  buttonRow: { display: 'grid', gap: 10, gridTemplateColumns: '1fr' } as React.CSSProperties,
  input: { width: '100%', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 18, border: '1px solid #dbe3ef', fontSize: 15, outline: 'none', background: '#ffffff' } as React.CSSProperties,
  textarea: { width: '100%', boxSizing: 'border-box', padding: '14px 16px', borderRadius: 18, border: '1px solid #dbe3ef', fontSize: 15, outline: 'none', background: '#ffffff', minHeight: 110, resize: 'vertical' } as React.CSSProperties,
  label: { display: 'block', marginBottom: 8, fontSize: 13, fontWeight: 700, color: '#475569' } as React.CSSProperties,
  card: { background: '#ffffff', border: '1px solid #dbe3ef', borderRadius: 22, padding: 16 } as React.CSSProperties,
  cardTitle: { fontSize: 18, fontWeight: 800, margin: 0 } as React.CSSProperties,
  cardSub: { fontSize: 13, color: '#64748b', marginTop: 4 } as React.CSSProperties,
  badge: { display: 'inline-block', padding: '6px 12px', borderRadius: 999, fontSize: 12, fontWeight: 800 } as React.CSSProperties,
  menuGrid: { display: 'grid', gap: 12, gridTemplateColumns: '1fr 1fr' } as React.CSSProperties,
  menuTile: { borderRadius: 24, border: '1px solid #dbe3ef', background: '#ffffff', padding: 16, textAlign: 'left', cursor: 'pointer', boxShadow: '0 4px 12px rgba(15,23,42,0.04)' } as React.CSSProperties,
  menuTileIcon: { width: 44, height: 44, borderRadius: 16, background: '#dbeafe', color: '#1d4ed8', display: 'grid', placeItems: 'center', fontSize: 20, fontWeight: 800 } as React.CSSProperties,
  menuTileTitle: { marginTop: 12, fontWeight: 800, fontSize: 16 } as React.CSSProperties,
  menuTileDesc: { marginTop: 6, fontSize: 13, color: '#64748b', lineHeight: 1.5 } as React.CSSProperties,
  row: { display: 'flex', justifyContent: 'space-between', gap: 12, padding: '10px 0', borderBottom: '1px solid #eef2f7' } as React.CSSProperties,
  statusBar: { position: 'fixed', left: '50%', bottom: 14, transform: 'translateX(-50%)', width: 'calc(100% - 24px)', maxWidth: 430, borderRadius: 20, background: '#ffffff', border: '1px solid #dbe3ef', boxShadow: '0 8px 24px rgba(15,23,42,0.12)', padding: '12px 14px', fontSize: 13, fontWeight: 700 } as React.CSSProperties,
  statusFlex: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 } as React.CSSProperties,
  back: { display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 12, cursor: 'pointer', border: 0, background: 'transparent', color: '#ffffff', fontWeight: 700, padding: 0 } as React.CSSProperties,
  successIcon: { width: 84, height: 84, borderRadius: 999, background: '#dcfce7', color: '#15803d', display: 'grid', placeItems: 'center', margin: '0 auto 16px', fontSize: 38, fontWeight: 900 } as React.CSSProperties,
};

const scannerOverlayStyle: React.CSSProperties = {
  position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.82)', zIndex: 60, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16,
};
const scanBoxStyle: React.CSSProperties = {
  position: 'absolute', left: '50%', top: '50%', width: '78%', maxWidth: 280, aspectRatio: '1 / 1', transform: 'translate(-50%, -50%)', border: '3px solid rgba(255,255,255,0.95)', borderRadius: 20, boxShadow: '0 0 0 9999px rgba(15,23,42,0.28)',
};

function Badge({ value }: { value: string }) {
  let style = { ...styles.badge, background: '#e2e8f0', color: '#334155' } as React.CSSProperties;
  if (value === 'tersedia' || value === 'aktif') style = { ...styles.badge, background: '#dcfce7', color: '#15803d' };
  if (value === 'dipinjam' || value === 'pending') style = { ...styles.badge, background: '#fef3c7', color: '#b45309' };
  if (value === 'dilupuskan') style = { ...styles.badge, background: '#e2e8f0', color: '#475569' };
  if (value === 'tidak aktif') style = { ...styles.badge, background: '#fee2e2', color: '#b91c1c' };
  return <span style={style}>{value}</span>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <div style={styles.section}><div style={styles.sectionTitle}>{title}</div>{children}</div>;
}

function InputField({ label, value, onChange, placeholder, type = 'text' }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; type?: string }) {
  return <div><label style={styles.label}>{label}</label><input type={type} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} style={styles.input} /></div>;
}

function TextareaField({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  return <div><label style={styles.label}>{label}</label><textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} style={styles.textarea} /></div>;
}

function SelectField({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: string[] }) {
  return <div><label style={styles.label}>{label}</label><select value={value} onChange={(e) => onChange(e.target.value)} style={styles.input}>{options.map((option) => <option key={option} value={option}>{option}</option>)}</select></div>;
}

function CardInfo({ title, subtitle, badge, children }: { title: string; subtitle?: string; badge?: string; children?: React.ReactNode }) {
  return (
    <div style={styles.card}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
        <div>
          <h3 style={styles.cardTitle}>{title}</h3>
          {subtitle ? <div style={styles.cardSub}>{subtitle}</div> : null}
        </div>
        {badge ? <Badge value={badge} /> : null}
      </div>
      {children ? <div style={{ marginTop: 12 }}>{children}</div> : null}
    </div>
  );
}

export default function App() {
  const [page, setPage] = useState<Page>('splash');
  const [online, setOnline] = useState(typeof navigator !== 'undefined' ? navigator.onLine : true);
  const [students, setStudents] = useState<Student[]>(readLocalJson(CACHE_KEYS.students, []));
  const [books, setBooks] = useState<Book[]>(readLocalJson(CACHE_KEYS.books, []));
  const [loans, setLoans] = useState<LoanRecord[]>(readLocalJson(CACHE_KEYS.loans, []));
  const [pendingQueue, setPendingQueue] = useState<PendingAction[]>(readLocalJson(CACHE_KEYS.queue, []));
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState('Memuatkan data sebenar...');
  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);
  const [selectedBook, setSelectedBook] = useState<Book | null>(null);
  const [selectedLoan, setSelectedLoan] = useState<LoanRecord | null>(null);
  const [manualStudentCode, setManualStudentCode] = useState('');
  const [manualBookCode, setManualBookCode] = useState('');
  const [manualReturnBookCode, setManualReturnBookCode] = useState('');
  const [checkBookCode, setCheckBookCode] = useState('');
  const [checkedBook, setCheckedBook] = useState<Book | null>(null);
  const [dueDate, setDueDate] = useState(todayPlus(7));
  const [submitting, setSubmitting] = useState(false);
  const [syncing] = useState(false);
  const [registerForm, setRegisterForm] = useState({ bookCode: '', title: '', author: '', collectionType: 'Buku Cerita', category: '', language: 'Bahasa Melayu', shelf: '', synopsis: '' });
  const [lastRegisteredBookCode, setLastRegisteredBookCode] = useState('');
  const [lastSyncAt, setLastSyncAt] = useState<string>(readLocalJson(CACHE_KEYS.lastSync, ''));
  const [scanMode] = useState<ScanMode>(null);
  const [scannerOpen] = useState(false);
  const [scannerMessage] = useState('Halakan kamera pada kod QR.');

  const booted = useRef(false);
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastScanRef = useRef('');

  useEffect(() => { writeLocalJson(CACHE_KEYS.students, students); }, [students]);
  useEffect(() => { writeLocalJson(CACHE_KEYS.books, books); }, [books]);
  useEffect(() => { writeLocalJson(CACHE_KEYS.loans, loans); }, [loans]);
  useEffect(() => { writeLocalJson(CACHE_KEYS.queue, pendingQueue); }, [pendingQueue]);
  useEffect(() => { writeLocalJson(CACHE_KEYS.lastSync, lastSyncAt); }, [lastSyncAt]);

  useEffect(() => {
    const onOn = () => setOnline(true);
    const onOff = () => setOnline(false);
    window.addEventListener('online', onOn);
    window.addEventListener('offline', onOff);
    return () => {
      window.removeEventListener('online', onOn);
      window.removeEventListener('offline', onOff);
    };
  }, []);

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void loadBootstrap();
  }, []);


  useEffect(() => {
    if (online && pendingQueue.length > 0) void syncPendingQueue();
  }, [online]);

  useEffect(() => {
    return () => {
      void stopScanner();
    };
  }, []);

  async function loadBootstrap() {
    setLoading(true);
    try {
      const data = await jsonpRequest<BootstrapData>('bootstrap');
      setStudents(data.students || []);
      setBooks(data.books || []);
      setLoans(data.loans || []);
      setRegisterForm((prev) => ({ ...prev, bookCode: getNextBookCode(data.books || []) }));
      setLastSyncAt(new Date().toISOString());
      setNotice('Data sebenar berjaya dimuatkan.');
    } catch (error) {
      if (students.length || books.length || loans.length) {
        setNotice('Offline: data cache dimuatkan daripada telefon.');
      } else {
        setNotice(getErrorMessage(error));
      }
    } finally {
      setLoading(false);
    }
  }

  function getNextBookCode(sourceBooks: Book[]) {
    let max = 0;
    sourceBooks.forEach((book) => {
      const match = String(book.bookCode || '').match(/^BUKU-(\d+)$/);
      if (match) max = Math.max(max, Number(match[1]));
    });
    return `BUKU-${String(max + 1).padStart(4, '0')}`;
  }

  const activeLoanSummary = useMemo(() => {
    if (!selectedStudent || !selectedBook) return null;
    return { student: selectedStudent.fullName, book: selectedBook.title, dueDate };
  }, [selectedStudent, selectedBook, dueDate]);

  function queueAction(action: PendingAction['action'], payload: Record<string, unknown>) {
    const queued: PendingAction = { id: 'q_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8), action, payload, createdAt: new Date().toISOString() };
    setPendingQueue((prev) => [...prev, queued]);
    return queued;
  }

  function resetLoan() {
    setSelectedStudent(null);
    setSelectedBook(null);
    setManualStudentCode('');
    setManualBookCode('');
    setDueDate(todayPlus(7));
  }

  function resetReturn() {
    setSelectedLoan(null);
    setSelectedBook(null);
    setManualReturnBookCode('');
  }

  async function stopScanner() {
    if (scannerRef.current) {
      try {
        await scannerRef.current.stop();
      } catch {
        // abaikan jika scanner belum bermula
      }
      try {
        await scannerRef.current.clear();
      } catch {
        // abaikan jika clear gagal
      }
      scannerRef.current = null;
    }
  }

  function closeScanner() {
    void stopScanner();
    setScannerOpen(false);
    setScanMode(null);
    setScannerMessage('Halakan kamera pada kod QR.');
  }

  async function openScanner(mode: Exclude<ScanMode, null>) {
  setScanMode(mode);
  setScannerOpen(true);
  setScannerMessage('Membuka kamera...');
  lastScanRef.current = '';

  window.setTimeout(async () => {
    try {
      await stopScanner();

      const scanner = new Html5Qrcode(SCANNER_REGION_ID);
      scannerRef.current = scanner;

      const cameras = await Html5Qrcode.getCameras();

      if (!cameras || cameras.length === 0) {
        throw new Error('Tiada kamera ditemui pada peranti ini.');
      }

      const backCamera =
        cameras.find((cam) =>
          /back|rear|environment|belakang/i.test(cam.label || ''),
        ) || cameras[cameras.length - 1];

      await scanner.start(
        backCamera.id,
        {
          fps: 10,
          qrbox: { width: 240, height: 240 },
          aspectRatio: 1,
        },
        (decodedText) => {
          applyScannedCode(mode, decodedText);
        },
        () => {
          // abaikan scan yang belum berjaya
        },
      );

      setScannerMessage(
        `Halakan kamera pada kod QR. Kamera digunakan: ${backCamera.label || 'kamera utama'}`,
      );
    } catch (error) {
      setScannerMessage('Kamera tidak dapat dimulakan. Gunakan input manual.');
      setNotice('Kamera tidak dapat diakses: ' + getErrorMessage(error));
    }
  }, 80);
}

  function closeScanner() {
    stopScanner();
    setScannerOpen(false);
    setScanMode(null);
    setScannerMessage('Halakan kamera pada kod QR.');
  }

  function findStudentByCodeFromValue(value: string) {
    const code = value.trim().toLowerCase();
    const found = students.find((s) => s.studentCode.toLowerCase() === code);
    if (!found) {
      setNotice('Kod murid tidak ditemui.');
      return;
    }
    setSelectedStudent(found);
    setNotice(`Murid ${found.fullName} berjaya dipilih.`);
  }

  function findBookByCodeFromValue(value: string) {
    const code = value.trim().toLowerCase();
    const found = books.find((b) => b.bookCode.toLowerCase() === code);
    if (!found) {
      setNotice('Kod buku tidak ditemui.');
      return;
    }
    setSelectedBook(found);
    setNotice(`Buku ${found.title} berjaya dipilih.`);
  }

  function findReturnLoanByBookCodeFromValue(value: string) {
    const code = value.trim().toLowerCase();
    const loan = loans.find((item) => item.bookCode.toLowerCase() === code && item.status === 'dipinjam');
    if (!loan) {
      setSelectedLoan(null);
      setSelectedBook(null);
      setNotice('Tiada rekod pinjaman aktif untuk kod buku ini.');
      return;
    }
    const book = books.find((b) => b.bookCode.toLowerCase() === code) || null;
    setSelectedLoan(loan);
    setSelectedBook(book);
    setNotice(`Rekod pinjaman aktif untuk ${loan.borrowerName} berjaya ditemui.`);
  }

  function findCheckedBookFromValue(value: string) {
    const code = value.trim().toLowerCase();
    const book = books.find((b) => b.bookCode.toLowerCase() === code) || null;
    if (!book) {
      setCheckedBook(null);
      setNotice('Kod buku tidak ditemui untuk semakan.');
      return;
    }
    setCheckedBook(book);
    setNotice(`Maklumat buku ${book.title} berjaya dipaparkan.`);
  }

  function applyScannedValue(mode: Exclude<ScanMode, null>, rawValue: string) {
    const value = rawValue.trim();
    if (!value) return;
    if (lastScanRef.current === `${mode}:${value}`) return;
    lastScanRef.current = `${mode}:${value}`;

    if (mode === 'student') {
      setManualStudentCode(value);
      closeScanner();
      window.setTimeout(() => findStudentByCodeFromValue(value), 120);
      return;
    }
    if (mode === 'loan-book') {
      setManualBookCode(value);
      closeScanner();
      window.setTimeout(() => findBookByCodeFromValue(value), 120);
      return;
    }
    if (mode === 'return-book') {
      setManualReturnBookCode(value);
      closeScanner();
      window.setTimeout(() => findReturnLoanByBookCodeFromValue(value), 120);
      return;
    }
    if (mode === 'check-book') {
      setCheckBookCode(value);
      closeScanner();
      window.setTimeout(() => findCheckedBookFromValue(value), 120);
    }
  }

  function findStudentByCode() { findStudentByCodeFromValue(manualStudentCode); }
  function findBookByCode() { findBookByCodeFromValue(manualBookCode); }
  function findReturnLoanByBookCode() { findReturnLoanByBookCodeFromValue(manualReturnBookCode); }
  function findCheckedBook() { findCheckedBookFromValue(checkBookCode); }

  function applyOfflineCreateLoan(student: Student, book: Book, payload: Record<string, unknown>) {
    const localLoan: LoanRecord = {
      id: Date.now(), loanCode: 'OFFLINE-' + Date.now(), studentCode: student.studentCode, borrowerName: student.fullName, borrowerShortName: student.shortName, className: student.className, bookCode: book.bookCode, bookTitle: book.title, loanDate: String(payload.loanDate || getToday()), dueDate: String(payload.dueDate || todayPlus(7)), returnDate: null, status: 'dipinjam', processedBy: String(payload.processedBy || 'QR PSS Offline'),
    };
    setLoans((prev) => [localLoan, ...prev]);
    setBooks((prev) => prev.map((item) => item.bookCode === book.bookCode ? { ...item, status: 'dipinjam' } : item));
  }

  function applyOfflineReturn(loan: LoanRecord) {
    setLoans((prev) => prev.map((item) => ((loan.loanCode && item.loanCode === loan.loanCode) || item.bookCode === loan.bookCode) ? { ...item, status: 'dipulangkan', returnDate: getToday() } : item));
    setBooks((prev) => prev.map((item) => item.bookCode === loan.bookCode ? { ...item, status: 'tersedia' } : item));
  }

  function applyOfflineAddBook(payload: Record<string, unknown>) {
    const newBook: Book = {
      id: Date.now(), bookCode: String(payload.bookCode || getNextBookCode(books)), title: String(payload.title || ''), author: String(payload.author || ''), collectionType: String(payload.collectionType || 'Buku Cerita'), category: String(payload.category || ''), language: String(payload.language || 'Bahasa Melayu'), shelf: String(payload.shelf || ''), status: 'tersedia', synopsis: String(payload.synopsis || ''),
    };
    setBooks((prev) => [...prev, newBook]);
  }

  async function syncPendingQueue() {
    if (!online || pendingQueue.length === 0 || syncing) return;
    setSyncing(true);
    try {
      const currentQueue = [...pendingQueue];
      for (const item of currentQueue) {
        await jsonpRequest<BootstrapData>(item.action, item.payload);
      }
      const data = await jsonpRequest<BootstrapData>('bootstrap');
      setStudents(data.students || []);
      setBooks(data.books || []);
      setLoans(data.loans || []);
      setPendingQueue([]);
      setLastSyncAt(new Date().toISOString());
      setRegisterForm((prev) => ({ ...prev, bookCode: getNextBookCode(data.books || []) }));
      setNotice('Semua transaksi offline berjaya diselaraskan.');
    } catch (error) {
      setNotice('Sync offline belum berjaya: ' + getErrorMessage(error));
    } finally {
      setSyncing(false);
    }
  }

  async function submitLoan() {
    if (!selectedStudent || !selectedBook) { setNotice('Sila pilih murid dan buku dahulu.'); return; }
    if (selectedStudent.status !== 'aktif') { setNotice('Murid tidak aktif untuk pinjaman.'); return; }
    if (selectedBook.status !== 'tersedia') { setNotice('Buku ini tidak tersedia untuk dipinjam.'); return; }
    const payload = { studentCode: selectedStudent.studentCode, bookCode: selectedBook.bookCode, loanDate: getToday(), dueDate, processedBy: online ? 'QR PSS' : 'QR PSS Offline' };
    setSubmitting(true);
    try {
      if (online) {
        const data = await jsonpRequest<BootstrapData>('createLoan', payload);
        setStudents(data.students || []);
        setBooks(data.books || []);
        setLoans(data.loans || []);
        setLastSyncAt(new Date().toISOString());
        setNotice('Pinjaman berjaya direkodkan ke Google Sheets.');
      } else {
        queueAction('createLoan', payload);
        applyOfflineCreateLoan(selectedStudent, selectedBook, payload);
        setNotice('Offline: pinjaman disimpan dalam telefon dan akan diselaraskan kemudian.');
      }
      setPage('loan-success');
    } catch (error) {
      setNotice(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitReturn() {
    if (!selectedLoan) { setNotice('Sila semak rekod pinjaman aktif dahulu.'); return; }
    const payload = { loanCode: selectedLoan.loanCode, bookCode: selectedLoan.bookCode, returnDate: getToday() };
    setSubmitting(true);
    try {
      if (online) {
        const data = await jsonpRequest<BootstrapData>('returnLoan', payload);
        setStudents(data.students || []);
        setBooks(data.books || []);
        setLoans(data.loans || []);
        setLastSyncAt(new Date().toISOString());
        setNotice('Pemulangan berjaya direkodkan ke Google Sheets.');
      } else {
        queueAction('returnLoan', payload);
        applyOfflineReturn(selectedLoan);
        setNotice('Offline: pemulangan disimpan dalam telefon dan akan diselaraskan kemudian.');
      }
      setPage('return-success');
    } catch (error) {
      setNotice(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  async function submitRegisterBook() {
    if (!registerForm.title.trim() || !registerForm.author.trim()) { setNotice('Sila isi tajuk dan penulis buku.'); return; }
    const payload = { bookCode: registerForm.bookCode.trim(), title: registerForm.title.trim(), author: registerForm.author.trim(), collectionType: registerForm.collectionType, category: registerForm.category.trim(), language: registerForm.language.trim(), shelf: registerForm.shelf.trim(), synopsis: registerForm.synopsis.trim() };
    setSubmitting(true);
    try {
      if (online) {
        const data = await jsonpRequest<BootstrapData>('addBook', payload);
        setStudents(data.students || []);
        setBooks(data.books || []);
        setLoans(data.loans || []);
        setLastRegisteredBookCode(registerForm.bookCode.trim());
        const nextCode = getNextBookCode(data.books || []);
        setRegisterForm({ bookCode: nextCode, title: '', author: '', collectionType: 'Buku Cerita', category: '', language: 'Bahasa Melayu', shelf: '', synopsis: '' });
        setLastSyncAt(new Date().toISOString());
        setNotice('Buku baharu berjaya direkodkan ke Google Sheets.');
      } else {
        queueAction('addBook', payload);
        applyOfflineAddBook(payload);
        setLastRegisteredBookCode(registerForm.bookCode.trim());
        setRegisterForm({ bookCode: getNextBookCode([...books, { id: Date.now(), bookCode: String(payload.bookCode), title: String(payload.title), author: String(payload.author), collectionType: String(payload.collectionType), category: String(payload.category), language: String(payload.language), shelf: String(payload.shelf), status: 'tersedia', synopsis: String(payload.synopsis) }]), title: '', author: '', collectionType: 'Buku Cerita', category: '', language: 'Bahasa Melayu', shelf: '', synopsis: '' });
        setNotice('Offline: buku baharu disimpan dalam telefon dan akan diselaraskan kemudian.');
      }
      setPage('register-success');
    } catch (error) {
      setNotice(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  }

  function renderSplash() {
    return <div style={styles.body}><div style={{ ...styles.center, padding: '22px 6px' }}><div style={styles.heroLogo}>QR</div><h2 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: '#0f172a' }}>{SCHOOL.schoolName}</h2><p style={{ margin: '12px 0 24px', fontSize: 15, lineHeight: 1.7, color: '#64748b' }}>Aplikasi mesra telefon untuk pinjaman, pemulangan, semakan, dan pendaftaran buku pusat sumber.</p><button style={styles.buttonPrimary} onClick={() => setPage('home')}>Mula</button></div></div>;
  }

  function renderHome() {
    return (
      <div style={styles.body}>
        <div style={{ marginBottom: 14, ...styles.card }}>
          <div style={{ fontSize: 13, color: '#64748b', fontWeight: 700 }}>Status sambungan</div>
          <div style={{ marginTop: 8, fontSize: 16, fontWeight: 800, color: online ? '#15803d' : '#b91c1c' }}>{online ? 'Online' : 'Offline'}</div>
          <div style={{ marginTop: 10, fontSize: 13, color: '#64748b' }}>Transaksi belum sync: <strong>{pendingQueue.length}</strong></div>
          <div style={{ marginTop: 6, fontSize: 12, color: '#64748b' }}>Sync terakhir: {lastSyncAt ? new Date(lastSyncAt).toLocaleString('ms-MY') : '-'}</div>
          <div style={{ marginTop: 12 }}><button style={{ ...styles.buttonSecondary, opacity: syncing ? 0.7 : 1 }} onClick={() => void syncPendingQueue()} disabled={syncing || pendingQueue.length === 0 || !online}>{syncing ? 'Sedang sync...' : 'Sync Data Sekarang'}</button></div>
        </div>
        <div style={styles.menuGrid}>
          <button style={styles.menuTile} onClick={() => { resetLoan(); setPage('loan-student'); }}><div style={styles.menuTileIcon}>QR</div><div style={styles.menuTileTitle}>Pinjaman Buku</div><div style={styles.menuTileDesc}>Scan atau masukkan kod murid dan buku.</div></button>
          <button style={styles.menuTile} onClick={() => { resetReturn(); setPage('return-book'); }}><div style={styles.menuTileIcon}>↺</div><div style={styles.menuTileTitle}>Pemulangan</div><div style={styles.menuTileDesc}>Scan atau masukkan kod buku untuk pemulangan.</div></button>
          <button style={styles.menuTile} onClick={() => { setCheckedBook(null); setCheckBookCode(''); setPage('check-book'); }}><div style={styles.menuTileIcon}>⌕</div><div style={styles.menuTileTitle}>Semak Buku</div><div style={styles.menuTileDesc}>Semakan cepat status dan maklumat buku.</div></button>
          <button style={styles.menuTile} onClick={() => setPage('register-book')}><div style={styles.menuTileIcon}>＋</div><div style={styles.menuTileTitle}>Daftar Buku</div><div style={styles.menuTileDesc}>Pendaftaran ringkas buku baharu pusat sumber.</div></button>
        </div>
      </div>
    );
  }

  function renderLoanStudent() {
    return (
      <div style={styles.body}>
        <Section title="Langkah 1: Kenal pasti murid">
          <div style={styles.buttonRow}>
            <button style={styles.buttonPrimary} onClick={() => openScanner('student')}>Scan QR Murid</button>
            <button style={styles.buttonSecondary}>Masukkan Kod Murid</button>
          </div>
        </Section>
        <Section title="Masukkan kod murid secara manual">
          <InputField label="Kod Murid" value={manualStudentCode} onChange={setManualStudentCode} placeholder="Contoh: MURID-0001" />
          <div style={{ marginTop: 12 }}><button style={styles.buttonPrimary} onClick={findStudentByCode}>Semak Murid</button></div>
        </Section>
        {selectedStudent ? <CardInfo title={selectedStudent.fullName} subtitle={selectedStudent.studentCode} badge={selectedStudent.status}><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Nama singkatan</div><div style={{ fontWeight: 800 }}>{selectedStudent.shortName}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Kelas</div><div style={{ fontWeight: 800 }}>{selectedStudent.className}</div></div><div style={{ display: 'grid', gap: 10, marginTop: 14 }}><button style={styles.buttonPrimary} onClick={() => setPage('loan-book')}>Teruskan Pilih Buku</button><button style={styles.buttonSecondary} onClick={() => { setSelectedStudent(null); setManualStudentCode(''); }}>Pilih Murid Lain</button></div></CardInfo> : null}
      </div>
    );
  }

  function renderLoanBook() {
    return (
      <div style={styles.body}>
        {selectedStudent ? <div style={{ ...styles.card, marginBottom: 14, background: '#eff6ff' }}><div style={{ fontSize: 12, fontWeight: 800, color: '#1d4ed8', letterSpacing: 1.2, textTransform: 'uppercase' }}>Murid dipilih</div><div style={{ marginTop: 8, fontSize: 18, fontWeight: 800 }}>{selectedStudent.fullName}</div><div style={{ marginTop: 4, fontSize: 13, color: '#64748b' }}>{selectedStudent.className}</div></div> : null}
        <Section title="Langkah 2: Kenal pasti buku">
          <div style={styles.buttonRow}><button style={styles.buttonPrimary} onClick={() => openScanner('loan-book')}>Scan QR Buku</button><button style={styles.buttonSecondary}>Masukkan Kod Buku</button></div>
        </Section>
        <Section title="Masukkan kod buku secara manual">
          <InputField label="Kod Buku" value={manualBookCode} onChange={setManualBookCode} placeholder="Contoh: BUKU-0001" />
          <div style={{ marginTop: 12 }}><button style={styles.buttonPrimary} onClick={findBookByCode}>Semak Buku</button></div>
        </Section>
        {selectedBook ? <CardInfo title={selectedBook.title} subtitle={selectedBook.bookCode} badge={selectedBook.status}><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Penulis</div><div style={{ fontWeight: 800 }}>{selectedBook.author}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Rak</div><div style={{ fontWeight: 800 }}>{selectedBook.shelf}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Bahasa</div><div style={{ fontWeight: 800 }}>{selectedBook.language}</div></div>{selectedBook.status === 'tersedia' ? <div style={{ marginTop: 14 }}><InputField label="Tarikh Perlu Pulang" value={dueDate} onChange={setDueDate} type="date" /><div style={{ display: 'grid', gap: 10, marginTop: 14 }}><button style={{ ...styles.buttonPrimary, opacity: submitting ? 0.7 : 1 }} disabled={submitting} onClick={submitLoan}>{submitting ? 'Menyimpan...' : online ? 'Sahkan Pinjaman' : 'Simpan Offline'}</button><button style={styles.buttonSecondary} onClick={() => { setSelectedBook(null); setManualBookCode(''); }}>Pilih Buku Lain</button></div></div> : <div style={{ marginTop: 14, borderRadius: 16, background: '#fff1f2', border: '1px solid #fecdd3', color: '#be123c', padding: 14, fontSize: 14, fontWeight: 700 }}>Buku ini tidak tersedia untuk dipinjam.</div>}</CardInfo> : null}
      </div>
    );
  }

  function renderLoanSuccess() {
    return <div style={styles.body}><div style={styles.center}><div style={styles.successIcon}>✓</div><div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a' }}>Pinjaman berjaya</div><div style={{ marginTop: 8, fontSize: 14, color: '#64748b' }}>{online ? 'Rekod telah dihantar ke Google Sheets.' : 'Rekod disimpan dalam telefon dan menunggu sync.'}</div></div>{activeLoanSummary ? <div style={{ marginTop: 18 }}><CardInfo title={activeLoanSummary.book} subtitle={activeLoanSummary.student}><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Tarikh pulang</div><div style={{ fontWeight: 800 }}>{activeLoanSummary.dueDate}</div></div></CardInfo></div> : null}<div style={{ display: 'grid', gap: 10, marginTop: 18 }}><button style={styles.buttonPrimary} onClick={() => { resetLoan(); setPage('loan-student'); }}>Pinjaman Baharu</button><button style={styles.buttonSecondary} onClick={() => { resetLoan(); setPage('home'); }}>Kembali ke Menu Utama</button></div></div>;
  }

  function renderReturnBook() {
    return (
      <div style={styles.body}>
        <Section title="Kenal pasti buku untuk pemulangan"><div style={styles.buttonRow}><button style={styles.buttonPrimary} onClick={() => openScanner('return-book')}>Scan QR Buku</button><button style={styles.buttonSecondary}>Masukkan Kod Buku</button></div></Section>
        <Section title="Masukkan kod buku secara manual"><InputField label="Kod Buku" value={manualReturnBookCode} onChange={setManualReturnBookCode} placeholder="Contoh: BUKU-0001" /><div style={{ marginTop: 12 }}><button style={styles.buttonPrimary} onClick={findReturnLoanByBookCode}>Semak Rekod Pinjaman</button></div></Section>
        {selectedLoan ? <CardInfo title={selectedBook?.title || selectedLoan.bookTitle || selectedLoan.bookCode} subtitle={selectedLoan.bookCode} badge="dipinjam"><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Peminjam</div><div style={{ fontWeight: 800 }}>{selectedLoan.borrowerName}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Kelas</div><div style={{ fontWeight: 800 }}>{selectedLoan.className}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Tarikh pinjam</div><div style={{ fontWeight: 800 }}>{selectedLoan.loanDate}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Tarikh pulang</div><div style={{ fontWeight: 800 }}>{selectedLoan.dueDate}</div></div><div style={{ display: 'grid', gap: 10, marginTop: 14 }}><button style={{ ...styles.buttonPrimary, opacity: submitting ? 0.7 : 1 }} disabled={submitting} onClick={submitReturn}>{submitting ? 'Menyimpan...' : online ? 'Sahkan Pemulangan' : 'Simpan Offline'}</button><button style={styles.buttonSecondary} onClick={resetReturn}>Pilih Buku Lain</button></div></CardInfo> : null}
      </div>
    );
  }

  function renderReturnSuccess() {
    return <div style={styles.body}><div style={styles.center}><div style={styles.successIcon}>✓</div><div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a' }}>Pemulangan berjaya</div><div style={{ marginTop: 8, fontSize: 14, color: '#64748b' }}>{online ? 'Rekod telah dihantar ke Google Sheets.' : 'Rekod disimpan dalam telefon dan menunggu sync.'}</div></div>{selectedLoan ? <div style={{ marginTop: 18 }}><CardInfo title={selectedBook?.title || selectedLoan.bookTitle || selectedLoan.bookCode} subtitle={selectedLoan.borrowerName}><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Tarikh pulang</div><div style={{ fontWeight: 800 }}>{getToday()}</div></div></CardInfo></div> : null}<div style={{ display: 'grid', gap: 10, marginTop: 18 }}><button style={styles.buttonPrimary} onClick={() => { resetReturn(); setPage('return-book'); }}>Pemulangan Seterusnya</button><button style={styles.buttonSecondary} onClick={() => { resetReturn(); setPage('home'); }}>Kembali ke Menu Utama</button></div></div>;
  }

  function renderCheckBook() {
    return <div style={styles.body}><Section title="Semak maklumat buku"><div style={styles.buttonRow}><button style={styles.buttonPrimary} onClick={() => openScanner('check-book')}>Scan QR Buku</button><button style={styles.buttonSecondary}>Masukkan Kod Buku</button></div></Section><Section title="Masukkan kod buku secara manual"><InputField label="Kod Buku" value={checkBookCode} onChange={setCheckBookCode} placeholder="Contoh: BUKU-0001" /><div style={{ marginTop: 12 }}><button style={styles.buttonPrimary} onClick={findCheckedBook}>Semak Buku</button></div></Section>{checkedBook ? <CardInfo title={checkedBook.title} subtitle={checkedBook.bookCode} badge={checkedBook.status}><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Penulis</div><div style={{ fontWeight: 800 }}>{checkedBook.author}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Jenis</div><div style={{ fontWeight: 800 }}>{checkedBook.collectionType}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Kategori</div><div style={{ fontWeight: 800 }}>{checkedBook.category}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Bahasa</div><div style={{ fontWeight: 800 }}>{checkedBook.language}</div></div><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Rak</div><div style={{ fontWeight: 800 }}>{checkedBook.shelf}</div></div><div style={{ marginTop: 12, color: '#475569', fontSize: 14, lineHeight: 1.6 }}>{checkedBook.synopsis || 'Tiada sinopsis.'}</div><div style={{ display: 'grid', gap: 10, marginTop: 14 }}><button style={styles.buttonSecondary} onClick={() => { setCheckedBook(null); setCheckBookCode(''); }}>Semak Buku Lain</button><button style={styles.buttonPrimary} onClick={() => setPage('home')}>Kembali ke Menu Utama</button></div></CardInfo> : null}</div>;
  }

  function renderRegisterBook() {
    return (
      <div style={styles.body}>
        <Section title="Daftar buku baharu"><InputField label="Kod Buku" value={registerForm.bookCode} onChange={(v) => setRegisterForm((prev) => ({ ...prev, bookCode: v }))} placeholder="Contoh: BUKU-0005" /><div style={{ marginTop: 10 }}><button style={styles.buttonSecondary} onClick={() => setRegisterForm((prev) => ({ ...prev, bookCode: getNextBookCode(books) }))}>Jana Kod Buku</button></div></Section>
        <Section title="Maklumat buku"><InputField label="Tajuk Buku" value={registerForm.title} onChange={(v) => setRegisterForm((prev) => ({ ...prev, title: v }))} /><div style={{ marginTop: 12 }}><InputField label="Penulis" value={registerForm.author} onChange={(v) => setRegisterForm((prev) => ({ ...prev, author: v }))} /></div><div style={{ marginTop: 12 }}><SelectField label="Jenis Koleksi" value={registerForm.collectionType} onChange={(v) => setRegisterForm((prev) => ({ ...prev, collectionType: v }))} options={['Buku Cerita', 'Buku Rujukan', 'Buku Teks Pusat Sumber']} /></div><div style={{ marginTop: 12 }}><InputField label="Kategori" value={registerForm.category} onChange={(v) => setRegisterForm((prev) => ({ ...prev, category: v }))} /></div><div style={{ marginTop: 12 }}><InputField label="Bahasa" value={registerForm.language} onChange={(v) => setRegisterForm((prev) => ({ ...prev, language: v }))} /></div><div style={{ marginTop: 12 }}><InputField label="Rak" value={registerForm.shelf} onChange={(v) => setRegisterForm((prev) => ({ ...prev, shelf: v }))} /></div><div style={{ marginTop: 12 }}><TextareaField label="Sinopsis" value={registerForm.synopsis} onChange={(v) => setRegisterForm((prev) => ({ ...prev, synopsis: v }))} /></div></Section>
        <div style={{ display: 'grid', gap: 10 }}><button style={{ ...styles.buttonPrimary, opacity: submitting ? 0.7 : 1 }} disabled={submitting} onClick={submitRegisterBook}>{submitting ? 'Menyimpan...' : online ? 'Simpan Buku Baharu' : 'Simpan Offline'}</button><button style={styles.buttonSecondary} onClick={() => setRegisterForm({ bookCode: getNextBookCode(books), title: '', author: '', collectionType: 'Buku Cerita', category: '', language: 'Bahasa Melayu', shelf: '', synopsis: '' })}>Kosongkan Borang</button></div>
      </div>
    );
  }

  function renderRegisterSuccess() {
    return <div style={styles.body}><div style={styles.center}><div style={styles.successIcon}>✓</div><div style={{ fontSize: 26, fontWeight: 800, color: '#0f172a' }}>Buku berjaya didaftarkan</div><div style={{ marginTop: 8, fontSize: 14, color: '#64748b' }}>{online ? 'Rekod telah dihantar ke Google Sheets.' : 'Rekod disimpan dalam telefon dan menunggu sync.'}</div></div><div style={{ marginTop: 18 }}><CardInfo title={lastRegisteredBookCode || 'Kod buku baharu'} subtitle="Kod buku yang baru direkodkan"><div style={styles.row}><div style={{ color: '#64748b', fontWeight: 700 }}>Tarikh rekod</div><div style={{ fontWeight: 800 }}>{getToday()}</div></div></CardInfo></div><div style={{ display: 'grid', gap: 10, marginTop: 18 }}><button style={styles.buttonPrimary} onClick={() => setPage('register-book')}>Daftar Buku Baharu</button><button style={styles.buttonSecondary} onClick={() => setPage('home')}>Kembali ke Menu Utama</button></div></div>;
  }

  function renderHeader() {
    const map: Record<Page, { title: string; subtitle: string; back?: Page }> = {
      splash: { title: SCHOOL.appName, subtitle: SCHOOL.subtitle },
      home: { title: 'Menu Utama QR', subtitle: 'Pilih modul operasi harian pusat sumber.', back: 'splash' },
      'loan-student': { title: 'Pinjaman Buku', subtitle: 'Langkah 1 daripada 2: pilih murid.', back: 'home' },
      'loan-book': { title: 'Pinjaman Buku', subtitle: 'Langkah 2 daripada 2: pilih buku.', back: 'loan-student' },
      'loan-success': { title: 'Pinjaman Berjaya', subtitle: 'Ringkasan transaksi pinjaman.', back: 'home' },
      'return-book': { title: 'Pemulangan Buku', subtitle: 'Semak rekod pinjaman aktif untuk buku.', back: 'home' },
      'return-success': { title: 'Pemulangan Berjaya', subtitle: 'Ringkasan transaksi pemulangan.', back: 'home' },
      'check-book': { title: 'Semak Buku', subtitle: 'Lihat maklumat penuh buku pusat sumber.', back: 'home' },
      'register-book': { title: 'Daftar Buku', subtitle: 'Masukkan maklumat buku baharu.', back: 'home' },
      'register-success': { title: 'Pendaftaran Berjaya', subtitle: 'Ringkasan buku baharu yang didaftarkan.', back: 'home' },
    };
    const current = map[page];
    return <div style={styles.header}>{page !== 'splash' && current.back ? <button style={styles.back} onClick={() => setPage(current.back!)}>← Kembali</button> : null}<div style={styles.headerTop}>QR PSS</div><h1 style={styles.title}>{current.title}</h1><p style={styles.subtitle}>{current.subtitle}</p></div>;
  }

  function renderBody() {
    if (loading) return <div style={{ ...styles.body, textAlign: 'center', fontWeight: 700, color: '#64748b' }}>Sedang memuatkan data...</div>;
    if (page === 'splash') return renderSplash();
    if (page === 'home') return renderHome();
    if (page === 'loan-student') return renderLoanStudent();
    if (page === 'loan-book') return renderLoanBook();
    if (page === 'loan-success') return renderLoanSuccess();
    if (page === 'return-book') return renderReturnBook();
    if (page === 'return-success') return renderReturnSuccess();
    if (page === 'check-book') return renderCheckBook();
    if (page === 'register-book') return renderRegisterBook();
    return renderRegisterSuccess();
  }

  return (
    <div style={styles.app}>
      <div style={styles.phone}><div style={styles.shell}>{renderHeader()}{renderBody()}</div></div>
      <div style={styles.statusBar}><div style={styles.statusFlex}><div>{notice}</div><div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>{pendingQueue.length > 0 ? <Badge value="pending" /> : null}<Badge value={online ? 'aktif' : 'tidak aktif'} /></div></div></div>

      {scannerOpen ? (
        <div style={scannerOverlayStyle}>
          <div style={{ width: '100%', maxWidth: 430, background: '#0f172a', borderRadius: 24, overflow: 'hidden', border: '1px solid rgba(255,255,255,0.12)' }}>
            <div style={{ padding: 16, color: '#fff' }}>
              <div style={{ fontSize: 12, fontWeight: 800, letterSpacing: 2, textTransform: 'uppercase', opacity: 0.8 }}>Imbas QR</div>
              <div style={{ marginTop: 8, fontSize: 22, fontWeight: 800 }}>{scanMode === 'student' ? 'Scan QR Murid' : 'Scan QR Buku'}</div>
              <div style={{ marginTop: 8, fontSize: 14, lineHeight: 1.6, opacity: 0.92 }}>{scannerMessage}</div>
            </div>
            <div style={{ position: 'relative', background: '#020617', minHeight: 320 }}>
              <div id={SCANNER_REGION_ID} style={{ minHeight: 320 }} />
              <div style={scanBoxStyle} />
            </div>
            <div style={{ padding: 16, background: '#0f172a' }}>
              <button style={styles.buttonSecondary} onClick={closeScanner}>Tutup Kamera</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
