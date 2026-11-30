# Employee pages

Cashier/barista workspace screens belong here: POS, serving orders, own attendance/schedule and submitting restock requests when implemented. Both job functions use EMPLOYEE; do not introduce separate roles without a requirement. Reuse shared inventory/log/alert/profile screens. See the [page organization](../README.md).

## Page files

My Restock Requests lets staff request ingredients and see their own request history. My Attendance supports clock-in, clock-out and personal history. My Schedule lists upcoming assigned shifts. The dashboard shows open orders, personal order count and open alerts.

- [EmployeeDashboardPage.tsx](EmployeeDashboardPage.tsx): Employee Dashboard
- [MyAttendancePage.tsx](MyAttendancePage.tsx): My Attendance
- [MyRestockRequestsPage.tsx](MyRestockRequestsPage.tsx): My Restock Requests
- [MySchedulePage.tsx](MySchedulePage.tsx): My Schedule
