import { Navigate, Route, Routes } from 'react-router-dom'
import { auth } from './api'
import { Landing, Login, NewStore, Signup, StoreList } from './platform/Platform'
import AdminLayout from './admin/AdminLayout'
import PlatformAdmin from './platform/PlatformAdmin'
import AdminOverview from './admin/Overview'
import { OrderDetail, Orders } from './admin/Orders'
import { ProductEdit, Products } from './admin/Products'
import Inventory from './admin/Inventory'
import Customers from './admin/Customers'
import Promotions from './admin/Promotions'
import Support from './admin/Support'
import Bookings from './admin/Bookings'
import Reports from './admin/Reports'
import Settings from './admin/Settings'
import ShopLayout from './shop/ShopLayout'
import { ShopHome, ShopListing } from './shop/Browse'
import ProductPage from './shop/ProductPage'
import { Cart, Checkout } from './shop/Checkout'
import { Help, OrderStatusPage } from './shop/Help'
import Account from './shop/Account'

function RequireAuth({ children }: { children: React.ReactNode }) {
  return auth.token ? <>{children}</> : <Navigate to="/login" replace />
}

export default function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/login" element={<Login />} />
      <Route path="/signup" element={<Signup />} />
      <Route path="/stores" element={<RequireAuth><StoreList /></RequireAuth>} />
      <Route path="/platform-admin" element={<RequireAuth><PlatformAdmin /></RequireAuth>} />
      <Route path="/stores/new" element={<RequireAuth><NewStore /></RequireAuth>} />

      <Route path="/admin/:storeId" element={<RequireAuth><AdminLayout /></RequireAuth>}>
        <Route index element={<AdminOverview />} />
        <Route path="orders" element={<Orders />} />
        <Route path="orders/:number" element={<OrderDetail />} />
        <Route path="products" element={<Products />} />
        <Route path="products/:productId" element={<ProductEdit />} />
        <Route path="inventory" element={<Inventory />} />
        <Route path="customers" element={<Customers />} />
        <Route path="promotions" element={<Promotions />} />
        <Route path="support" element={<Support />} />
        <Route path="bookings" element={<Bookings />} />
        <Route path="reports" element={<Reports />} />
        <Route path="settings" element={<Settings />} />
      </Route>

      <Route path="/s/:slug" element={<ShopLayout />}>
        <Route index element={<ShopHome />} />
        <Route path="shop" element={<ShopListing />} />
        <Route path="c/:category" element={<ShopListing />} />
        <Route path="p/:productSlug" element={<ProductPage />} />
        <Route path="cart" element={<Cart />} />
        <Route path="checkout" element={<Checkout />} />
        <Route path="order/:number" element={<OrderStatusPage />} />
        <Route path="help" element={<Help />} />
        <Route path="account" element={<Account />} />
      </Route>

      <Route path="*" element={<div className="container" style={{ padding: 48 }}><h1>Page not found</h1></div>} />
    </Routes>
  )
}
