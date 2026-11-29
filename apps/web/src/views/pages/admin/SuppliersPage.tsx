import { useState } from 'react'
import type { Membership } from '../../../models/auth'
import type { Supplier } from '../../../models/inventory'
import { archiveSupplier, listSuppliers, saveSupplier } from '../../../services/inventory'
import RecordDialog from '../../components/RecordDialog'
import useShopList from '../../components/useShopList'

type Dialog = { mode: 'add' } | { mode: 'edit' | 'archive'; supplier: Supplier }
const contactFields = [
  { name: 'contactPerson', label: 'Contact person', type: 'text', maxLength: 150 },
  { name: 'phone', label: 'Phone', type: 'tel', maxLength: 30 },
  { name: 'email', label: 'Email', type: 'email', maxLength: 255 },
] as const

export default function SuppliersPage({ membership }: { membership?: Membership }) {
  const shopId = membership?.permissions.includes('suppliers.manage') ? membership.shopId : undefined
  const { records, setRecords, error, retry } = useShopList(shopId, listSuppliers)
  const [dialog, setDialog] = useState<Dialog | null>(null)
  const [notice, setNotice] = useState('')
  if (!shopId) return <p>You do not have permission to manage suppliers in this shop.</p>
  const close = () => setDialog(null)
  const open = (next: Dialog) => { setNotice(''); setDialog(next) }
  const selected = dialog && dialog.mode !== 'add' ? dialog.supplier : undefined

  return <section aria-labelledby="supplier-title">
    <h1 id="supplier-title">Suppliers</h1>
    {notice && <p className="form-message" role="status">{notice}</p>}
    {error && <><p className="form-message" role="alert">{error}</p><button type="button" className="button button-secondary" onClick={retry}>Try again</button></>}
    {!records && !error && <p role="status">Loading suppliers…</p>}
    {records && <>
      <div className="record-actions record-toolbar"><button type="button" className="button" onClick={() => open({ mode: 'add' })}>Add supplier</button></div>
      {records.length === 0 ? <p>No suppliers yet.</p> : <div className="record-table" tabIndex={0} role="region" aria-label="Suppliers table">
        <table><thead><tr><th scope="col">Supplier</th><th scope="col">Contact</th><th scope="col">Address</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead>
          <tbody>{records.map(supplier => <tr key={supplier.supplierId}>
            <th scope="row">{supplier.name}</th>
            <td>{contactFields.map(({ name }) => supplier[name] && <div key={name}>{supplier[name]}</div>)}</td>
            <td>{supplier.address ?? '—'}</td>
            <td>{supplier.isActive ? 'Active' : 'Archived'}</td>
            <td>{supplier.isActive && <div className="record-actions">
              <button className="link-button" type="button" aria-label={`Edit ${supplier.name}`} onClick={() => open({ mode: 'edit', supplier })}>Edit</button>
              <button className="link-button" type="button" aria-label={`Archive ${supplier.name}`} onClick={() => open({ mode: 'archive', supplier })}>Archive</button>
            </div>}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </>}
    {dialog?.mode === 'archive' && selected && <RecordDialog title={`Archive ${selected.name}?`} submitLabel="Archive supplier" onClose={close}
      onSubmit={async (_, signal) => {
        await archiveSupplier(shopId, selected.supplierId, signal)
        if (signal.aborted) return
        setRecords(current => current?.map(item => item.supplierId === selected.supplierId ? { ...item, isActive: false } : item) ?? null)
        setNotice('Supplier archived.')
      }}><p>The supplier will no longer be available for new restocks. Existing records are kept.</p></RecordDialog>}
    {dialog && dialog.mode !== 'archive' && <RecordDialog title={dialog.mode === 'add' ? 'Add supplier' : `Edit ${selected?.name}`} submitLabel="Save supplier" onClose={close}
      onSubmit={async (fields, signal) => {
        const value = (field: string) => String(fields.get(field) ?? '').trim()
        const saved = await saveSupplier(shopId, selected?.supplierId, {
          name: value('name'),
          contactPerson: value('contactPerson') || null,
          phone: value('phone') || null,
          email: value('email') || null,
          address: value('address') || null,
        }, signal)
        if (signal.aborted) return
        setRecords(current => (selected ? (current ?? []).map(item => item.supplierId === saved.supplierId ? saved : item) : [...(current ?? []), saved])
          .sort((a, b) => a.name.localeCompare(b.name)))
        setNotice('Supplier saved.')
      }}>
      <div className="field"><label htmlFor="supplier-name">Name</label><input id="supplier-name" name="name" required maxLength={150} defaultValue={selected?.name} /></div>
      {contactFields.map(field => <div className="field" key={field.name}>
        <label htmlFor={`supplier-${field.name}`}>{field.label}</label>
        <input id={`supplier-${field.name}`} name={field.name} type={field.type} maxLength={field.maxLength} defaultValue={selected?.[field.name] ?? ''} />
      </div>)}
      <div className="field"><label htmlFor="supplier-address">Address</label><textarea id="supplier-address" name="address" rows={3} maxLength={1000} defaultValue={selected?.address ?? ''} /></div>
    </RecordDialog>}
  </section>
}
