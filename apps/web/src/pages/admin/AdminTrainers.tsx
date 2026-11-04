import { useEffect, useState } from "react";
import { api } from "../../lib/api";

export function AdminTrainers() {
  const [rows, setRows] = useState<any[]>([]);
  useEffect(() => { api<any[]>("/admin/trainers").then(setRows); }, []);
  return (
    <div>
      <h1>Trainers</h1>
      <div className="panel">
        <table>
          <thead><tr><th>Name</th><th>Email</th><th>Bio</th><th>Active</th></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id}>
                <td>{t.profile.fullName || "—"}</td>
                <td>{t.profile.email}</td>
                <td>
                  <input
                    defaultValue={t.bio || ""}
                    onBlur={async (e) => {
                      await api(`/admin/trainers/${t.id}`, { method: "PATCH", body: JSON.stringify({ bio: e.target.value }) });
                    }}
                  />
                </td>
                <td>
                  <input
                    type="checkbox"
                    defaultChecked={t.isActive}
                    onChange={async (e) => {
                      await api(`/admin/trainers/${t.id}`, { method: "PATCH", body: JSON.stringify({ isActive: e.target.checked }) });
                    }}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
