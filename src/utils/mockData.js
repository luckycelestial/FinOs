// Mock Data & Utilities for Demo UPI Payment Simulation

export const DEMO_MERCHANTS = [
  {
    id: 'catering',
    name: 'Catering Events Demo',
    upiId: 'cateringdemo@mock',
    category: 'Food & Catering Services',
    verified: true,
    avatarBg: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
    badgeColor: '#10b981',
    initial: 'C',
    defaultAmount: 1500,
    note: 'Catering advance payment'
  },
  {
    id: 'cafeteria',
    name: 'Campus Cafeteria Mock',
    upiId: 'cafeteria@mockupi',
    category: 'College Canteen & Snacks',
    verified: true,
    avatarBg: 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)',
    badgeColor: '#f59e0b',
    initial: 'C',
    defaultAmount: 180,
    note: 'Lunch and beverages'
  },
  {
    id: 'bookstore',
    name: 'College Bookstore Demo',
    upiId: 'bookstore@mockupi',
    category: 'Academic Books & Supplies',
    verified: true,
    avatarBg: 'linear-gradient(135deg, #6366f1 0%, #4f46e5 100%)',
    badgeColor: '#6366f1',
    initial: 'B',
    defaultAmount: 450,
    note: 'Semester lab manual'
  },
  {
    id: 'labsupplies',
    name: 'Project Lab Supplies Demo',
    upiId: 'labsupplies@mock',
    category: 'Electronics & Component Kits',
    verified: true,
    avatarBg: 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)',
    badgeColor: '#ec4899',
    initial: 'P',
    defaultAmount: 850,
    note: 'Microcontroller & sensors kit'
  },
  {
    id: 'techfest',
    name: 'Annual TechFest 2026 Demo',
    upiId: 'techfest2026@mockupi',
    category: 'Hackathon Registration',
    verified: true,
    avatarBg: 'linear-gradient(135deg, #8b5cf6 0%, #7c3aed 100%)',
    badgeColor: '#8b5cf6',
    initial: 'T',
    defaultAmount: 300,
    note: 'Team hackathon entry fee'
  }
];

export const DEMO_USER = {
  name: 'Student Demo User',
  upiId: 'studentdemo@mockbank',
  bankName: 'State Mock Bank',
  accountNumberMasked: '•••• 4321',
  initialBalance: 25000.00
};

export const DEMO_PIN = '1234';

// Helper to generate a realistic random demo transaction ID
export function generateDemoTxnId() {
  const timestamp = Date.now().toString().slice(-6);
  const randomPart = Math.floor(100000 + Math.random() * 900000);
  return `TXN-MOCK-${timestamp}${randomPart}`;
}

// Helper to generate a 12-digit mock UTR / Reference ID
export function generateDemoUtr() {
  return `6289${Math.floor(10000000 + Math.random() * 90000000)}`;
}

// Helper to format currency in INR style
export function formatINR(amount) {
  const num = Number(amount);
  if (isNaN(num)) return '0.00';
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

// Helper to format date & time
export function getFormattedDateTime(date = new Date()) {
  const options = {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true
  };
  return date.toLocaleString('en-IN', options);
}
