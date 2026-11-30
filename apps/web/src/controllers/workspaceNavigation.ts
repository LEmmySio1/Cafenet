import OwnershipPage from '../views/pages/admin/OwnershipPage'
import type { ComponentType } from 'react'
import type { ShopNotifications } from './useShopNotifications'
import type { Membership, Profile } from '../models/auth'
import AuditLogsPage from '../views/pages/admin/AuditLogsPage'
import BestSellersPage from '../views/pages/admin/BestSellersPage'
import DrinksRecipesPage from '../views/pages/admin/DrinksRecipesPage'
import EmployeeAccountsPage from '../views/pages/admin/EmployeeAccountsPage'
import ManagerDashboardPage from '../views/pages/admin/ManagerDashboardPage'
import RestockHistoryPage from '../views/pages/admin/RestockHistoryPage'
import RestockRequestsPage from '../views/pages/admin/RestockRequestsPage'
import SalesOverviewPage from '../views/pages/admin/SalesOverviewPage'
import StaffAttendancePage from '../views/pages/admin/StaffAttendancePage'
import StaffSchedulesPage from '../views/pages/admin/StaffSchedulesPage'
import SuppliersPage from '../views/pages/admin/SuppliersPage'
import EmployeeDashboardPage from '../views/pages/employee/EmployeeDashboardPage'
import MyAttendancePage from '../views/pages/employee/MyAttendancePage'
import MyRestockRequestsPage from '../views/pages/employee/MyRestockRequestsPage'
import ShopSettingsPage from '../views/pages/admin/ShopSettingsPage'
import MySchedulePage from '../views/pages/employee/MySchedulePage'
import AdjustmentsWastePage from '../views/pages/shared/AdjustmentsWastePage'
import ChangePasswordPage from '../views/pages/shared/ChangePasswordPage'
import IngredientLogsPage from '../views/pages/shared/IngredientLogsPage'
import InventoryPage from '../views/pages/shared/InventoryPage'
import MyProfilePage from '../views/pages/shared/MyProfilePage'
import NotificationsPage from '../views/pages/shared/NotificationsPage'
import OrdersPage from '../views/pages/shared/OrdersPage'
import POSPage from '../views/pages/shared/POSPage'

// Menus follow the permissions /me returns for the active membership; they only shape presentation.
// 'unless' hides a personal page when the user has the management version of it.
type WorkspaceRoute = { slug: string; label: string; group: string; component: ComponentType<{ onProfileSaved?: (profile: Profile) => void; onShopNameSaved?: (shopId: string, shopName: string) => void; membership?: Membership; currentUserId?: string; notifications?: ShopNotifications }>; permission?: string; unless?: string; hideFromSidebar?: boolean; hideFromSidebarWith?: string }

export function allowedRoutes(routes: readonly WorkspaceRoute[], permissions: readonly string[]): WorkspaceRoute[] {
  return routes.filter(route => !route.permission || (permissions.includes(route.permission) && !(route.unless && permissions.includes(route.unless))))
}


export const shopRoutes: readonly WorkspaceRoute[] = [
  { slug: 'dashboard', label: 'Dashboard', group: 'Daily work', component: ManagerDashboardPage, permission: 'finance.view' },
  { slug: 'dashboard', label: 'Dashboard', group: 'Daily work', component: EmployeeDashboardPage, permission: 'pos.use', unless: 'finance.view' },
  { slug: 'pos', label: 'Point of Sale', group: 'Daily work', component: POSPage, permission: 'pos.use' },
  { slug: 'orders', label: 'Orders', group: 'Daily work', component: OrdersPage, permission: 'orders.view' },
  { slug: 'notifications', label: 'Notifications', group: 'Daily work', component: NotificationsPage, permission: 'notifications.view' },
  { slug: 'inventory', label: 'Ingredients & Stock', group: 'Inventory', component: InventoryPage, permission: 'inventory.view' },
  { slug: 'my-restock-requests', label: 'My Restock Requests', group: 'Inventory', component: MyRestockRequestsPage, permission: 'restockRequests.create', hideFromSidebarWith: 'restockRequests.review' },
  { slug: 'restock-requests', label: 'Restock Requests', group: 'Inventory', component: RestockRequestsPage, permission: 'restockRequests.review' },
  { slug: 'restock-history', label: 'Receive Stock', group: 'Inventory', component: RestockHistoryPage, permission: 'inventory.receive' },
  { slug: 'ingredient-logs', label: 'Ingredient Logs', group: 'Inventory', component: IngredientLogsPage, permission: 'inventory.view', hideFromSidebar: true },
  { slug: 'adjustments', label: 'Adjustments & Waste', group: 'Inventory', component: AdjustmentsWastePage, permission: 'inventory.adjust', hideFromSidebar: true },
  { slug: 'waste', label: 'Record waste', group: 'Inventory', component: AdjustmentsWastePage, permission: 'inventory.recordWaste', unless: 'inventory.adjust' },
  { slug: 'suppliers', label: 'Suppliers', group: 'Inventory', component: SuppliersPage, permission: 'suppliers.manage', hideFromSidebarWith: 'inventory.receive' },
  { slug: 'drinks', label: 'Drinks & Recipes', group: 'Menu & sales', component: DrinksRecipesPage, permission: 'menu.manage' },
  { slug: 'sales', label: 'Sales Overview', group: 'Menu & sales', component: SalesOverviewPage, permission: 'finance.view' },
  { slug: 'best-sellers', label: 'Best Sellers & Trends', group: 'Menu & sales', component: BestSellersPage, permission: 'finance.view', hideFromSidebar: true },
  { slug: 'staff', label: 'Employee Accounts', group: 'Team', component: EmployeeAccountsPage, permission: 'staff.manageEmployees' },
  { slug: 'attendance', label: 'Staff Attendance', group: 'Team', component: StaffAttendancePage, permission: 'attendance.manage' },
  { slug: 'schedules', label: 'Staff Schedules', group: 'Team', component: StaffSchedulesPage, permission: 'schedules.manage' },
  { slug: 'my-attendance', label: 'My Attendance', group: 'My work', component: MyAttendancePage, permission: 'attendance.own', unless: 'attendance.manage' },
  { slug: 'my-schedule', label: 'My Schedule', group: 'My work', component: MySchedulePage, permission: 'schedule.own', unless: 'schedules.manage' },
  { slug: 'transfer-ownership', label: 'Transfer Ownership', group: 'Team', component: OwnershipPage, permission: 'ownership.transfer', hideFromSidebar: true },
  { slug: 'shop-settings', label: 'Shop Settings', group: 'Team', component: ShopSettingsPage, permission: 'shop.settings' },
  { slug: 'audit-logs', label: 'Audit Logs', group: 'Records', component: AuditLogsPage, permission: 'audit.view' },
]
export const accountRoutes: readonly WorkspaceRoute[] = [
  { slug: 'profile', label: 'My Profile', group: 'Account', component: MyProfilePage },
  { slug: 'change-password', label: 'Change Password', group: 'Account', component: ChangePasswordPage, hideFromSidebar: true },
]

