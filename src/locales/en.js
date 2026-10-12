/**
 * BONG BEAUTY SALON — TỪ ĐIỂN TIẾNG ANH (ENGLISH LOCALE)
 */

export const en = {
  common: {
    appName: "BongBeauty",
    salonTagline: "Professional Salon Booking & Management System",
    save: "Save",
    cancel: "Cancel",
    delete: "Delete",
    edit: "Edit",
    close: "Close",
    confirm: "Confirm",
    search: "Search...",
    filter: "Filter",
    sort: "Sort",
    actions: "Actions",
    status: "Status",
    loading: "Loading data...",
    noData: "No data available.",
    all: "All",
    resetDemo: "Reset Demo Data",
    language: "Language",
    vietnamese: "Tiếng Việt",
    english: "English",
    backToHome: "Back to Home",
    viewAdmin: "Admin Portal",
    viewBooking: "Book Now"
  },
  nav: {
    dashboard: "Dashboard",
    appointments: "Appointments",
    services: "Services",
    staff: "Staff",
    customers: "Customers",
    settings: "Settings"
  },
  booking: {
    title: "Salon Appointment Booking",
    step1: "Select Services",
    step2: "Select Specialist",
    step3: "Select Date & Time",
    step4: "Customer Information",
    summary: "Appointment Summary",
    selectedServices: "Selected Services",
    totalDuration: "Total Duration",
    totalPrice: "Total Amount",
    minutes: "mins",
    selectStaff: "Choose your specialist",
    anyStaff: "Any specialist (Earliest availability)",
    selectDate: "Select appointment date",
    selectTime: "Select an available time slot",
    customerName: "Full name",
    phone: "Phone number",
    email: "Email address (optional)",
    notes: "Special requests / Notes",
    confirmBooking: "Confirm Booking",
    bookingSuccess: "Booking Confirmed!",
    bookingCode: "Your Booking Code",
    keepCodeNote: "Please present this code when arriving at the salon."
  },
  status: {
    pending: "Pending",
    confirmed: "Confirmed",
    checked_in: "Checked In",
    in_progress: "In Progress",
    completed: "Completed",
    cancelled: "Cancelled",
    no_show: "No Show"
  },
  dashboard: {
    title: "Salon Management Dashboard",
    totalBookings: "Total Bookings",
    todayBookings: "Today's Bookings",
    pendingBookings: "Pending Review",
    completedBookings: "Completed",
    estimatedRevenue: "Estimated Revenue",
    totalCustomers: "Total Customers",
    totalStaff: "Total Staff",
    popularServices: "Popular Services",
    recentAppointments: "Recent Appointments"
  },
  validation: {
    required: "This field is required.",
    invalidPhone: "Phone number must be a valid 10-digit number.",
    invalidEmail: "Invalid email address format.",
    positivePrice: "Price must be a positive integer.",
    positiveDuration: "Duration must be greater than 0 minutes.",
    selectAtLeastOneService: "Please select at least one service.",
    selectSlot: "Please choose an appointment time slot.",
    pastDate: "Cannot select a date in the past."
  },
  toast: {
    seedSuccess: "Demo seed data initialized successfully!",
    resetSuccess: "Demo data has been reset to defaults.",
    deleteSuccess: "Record deleted successfully.",
    saveSuccess: "Information saved successfully.",
    errorOccurred: "An error occurred. Please try again."
  }
};
