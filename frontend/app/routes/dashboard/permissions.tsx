import { Loader } from "@/components/loader";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { fetchData, updateData } from "@/lib/fetch-util";
import { cn } from "@/lib/utils";
import { useAuth } from "@/provider/auth-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { useState } from "react";
import { toast } from "sonner";

type Group = "foh" | "boh" | "user";
type Role = Group | "admin";

interface AccessUser {
  _id: string;
  name: string;
  email: string;
  profilePicture?: string;
  /** cashier / bar: tài khoản cũ chưa xếp nhóm */
  role: Role | "cashier" | "bar";
  /** Có quyền riêng, không theo nhóm */
  custom: boolean;
  permissions: string[];
}
interface CatalogGroup {
  title: string;
  items: { key: string; label: string }[];
}
interface AccessData {
  catalog: CatalogGroup[];
  groups: Record<Group, string[]>;
  users: AccessUser[];
}

const GROUPS: [Group, string][] = [
  ["foh", "FOH"],
  ["boh", "BOH"],
  ["user", "Người dùng"],
];
const ROLES: [Role, string][] = [["admin", "Admin"], ...GROUPS];
const roleLabel = (role: AccessUser["role"]) => ROLES.find(([r]) => r === role)?.[1] ?? "Chưa xếp nhóm";

const KEY = ["access"];
const fold = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const same = (a: string[], b: string[]) => a.length === b.length && a.every((k) => b.includes(k));
const onError = (e: unknown) => {
  toast.error((axios.isAxiosError(e) && e.response?.data?.message) || "Lưu không được, thử lại.");
};

function PermissionList({ catalog, value, onChange, disabled }: { catalog: CatalogGroup[]; value: string[]; onChange: (v: string[]) => void; disabled?: boolean }) {
  const toggle = (keys: string[], on: boolean) => onChange(on ? [...new Set([...value, ...keys])] : value.filter((k) => !keys.includes(k)));
  return (
    <div className="grid gap-4 lg:grid-cols-2 2xl:grid-cols-3">
      {catalog.map((g) => {
        const keys = g.items.map((i) => i.key);
        const n = keys.filter((k) => value.includes(k)).length;
        return (
          <fieldset key={g.title} disabled={disabled} className="min-w-0 rounded-xl border border-slate-200 p-3">
            <legend className="sr-only">{g.title}</legend>
            <label className="flex cursor-pointer items-center gap-2.5 border-b border-slate-200 pb-2 text-sm font-bold text-slate-900">
              <Checkbox disabled={disabled} checked={n === keys.length} onCheckedChange={() => toggle(keys, n < keys.length)} />
              <span className="flex-1">{g.title}</span>
              <span className="text-xs font-medium tabular-nums text-slate-500">
                {n}/{keys.length}
              </span>
            </label>
            <div className="pt-1">
              {g.items.map((i) => (
                <label key={i.key} className="flex cursor-pointer items-center gap-2.5 rounded-md py-1.5 text-sm text-slate-700">
                  <Checkbox disabled={disabled} checked={value.includes(i.key)} onCheckedChange={(on) => toggle([i.key], on === true)} />
                  {i.label}
                </label>
              ))}
            </div>
          </fieldset>
        );
      })}
    </div>
  );
}

const Pills = <T extends string>({ options, value, onPick, disabled, label }: { options: [T, string][]; value: string; onPick: (v: T) => void; disabled?: boolean; label: string }) => (
  <div role="group" aria-label={label} className="flex flex-wrap gap-1.5">
    {options.map(([v, text]) => (
      <button
        key={v}
        type="button"
        disabled={disabled}
        aria-pressed={value === v}
        onClick={() => onPick(v)}
        className={cn(
          "h-9 rounded-full border px-4 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-60",
          value === v ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-600 hover:border-slate-400",
        )}
      >
        {text}
      </button>
    ))}
  </div>
);

function UserEditor({ user, data, isMe }: { user: AccessUser; data: AccessData; isMe: boolean }) {
  const queryClient = useQueryClient();
  const legacy = user.role === "cashier" || user.role === "bar";
  const [role, setRole] = useState<AccessUser["role"]>(user.role);
  const [custom, setCustom] = useState(user.custom);
  const [picked, setPicked] = useState(user.permissions);

  const isLegacy = role === "cashier" || role === "bar";
  const all = data.catalog.flatMap((g) => g.items.map((i) => i.key));
  const shown = role === "admin" ? all : isLegacy || custom ? picked : data.groups[role as Group];
  const dirty = role !== user.role || (role !== "admin" && (custom !== user.custom || (custom && !same(picked, user.permissions))));

  const save = useMutation({
    mutationFn: () => updateData<AccessUser>(`/access/users/${user._id}`, { role, permissions: role !== "admin" && custom ? picked : null }),
    onSuccess: (saved) => {
      queryClient.setQueryData<AccessData>(KEY, (d) => d && { ...d, users: d.users.map((u) => (u._id === saved._id ? saved : u)) });
      toast.success(`Đã lưu quyền của ${saved.name}.`);
    },
    onError,
  });

  return (
    <div className="space-y-4">
      <div>
        <h2 className="truncate text-lg font-bold text-slate-900">{user.name}</h2>
        <p className="truncate text-sm text-slate-500">{user.email}</p>
      </div>
      {isMe && <p className="text-sm text-slate-600">Đây là tài khoản của bạn. Để tránh tự khóa mình, chỉ admin khác mới đổi được quyền này.</p>}
      {legacy && isLegacy && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Tài khoản có từ trước khi phân quyền, đang vào được các trang như cũ. Chọn nhóm để bắt đầu giới hạn.
        </p>
      )}
      <Pills
        label="Nhóm"
        options={ROLES}
        value={role}
        disabled={isMe}
        onPick={(r) => {
          setRole(r);
          setCustom(false);
        }}
      />
      {role !== "admin" && !isLegacy && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-slate-600">
          <span>{custom ? "Quyền riêng của tài khoản này." : `Đang theo quyền chung của nhóm ${roleLabel(role)}. Tick / bỏ tick để đặt quyền riêng.`}</span>
          {custom && !isMe && (
            <button type="button" onClick={() => setCustom(false)} className="font-semibold text-blue-700 hover:underline">
              Dùng lại quyền của nhóm
            </button>
          )}
        </div>
      )}
      {role === "admin" && <p className="text-sm text-slate-600">Admin vào được mọi trang và trang Phân quyền.</p>}
      <PermissionList
        catalog={data.catalog}
        value={shown}
        disabled={isMe || role === "admin" || isLegacy}
        onChange={(v) => {
          setPicked(v);
          setCustom(true);
        }}
      />
      {!isMe && (
        <Button disabled={!dirty || save.isPending} onClick={() => save.mutate()}>
          {save.isPending ? "Đang lưu..." : "Lưu quyền"}
        </Button>
      )}
    </div>
  );
}

function GroupEditor({ group, data }: { group: Group; data: AccessData }) {
  const queryClient = useQueryClient();
  const [picked, setPicked] = useState(data.groups[group]);
  const members = data.users.filter((u) => u.role === group && !u.custom).length;
  const save = useMutation({
    mutationFn: () => updateData(`/access/groups/${group}`, { permissions: picked }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: KEY });
      toast.success(`Đã lưu quyền nhóm ${roleLabel(group)}.`);
    },
    onError,
  });
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        Áp dụng cho {members} tài khoản thuộc nhóm {roleLabel(group)} đang theo quyền nhóm. Người có quyền riêng không bị đổi.
        {group === "user" && " Tài khoản mới đăng ký tự vào nhóm này."}
      </p>
      <PermissionList catalog={data.catalog} value={picked} onChange={setPicked} />
      <Button disabled={same(picked, data.groups[group]) || save.isPending} onClick={() => save.mutate()}>
        {save.isPending ? "Đang lưu..." : `Lưu quyền nhóm ${roleLabel(group)}`}
      </Button>
    </div>
  );
}

export default function PermissionsPage() {
  const { user: me } = useAuth();
  const { data, isError, refetch } = useQuery({ queryKey: KEY, queryFn: () => fetchData<AccessData>("/access") });
  const [tab, setTab] = useState<"users" | "groups">("users");
  const [group, setGroup] = useState<Group>("foh");
  const [selectedId, setSelectedId] = useState("");
  const [q, setQ] = useState("");

  if (isError && !data) {
    return (
      <div className="py-16 text-center text-sm text-slate-600">
        <p className="mb-3">Không tải được danh sách phân quyền.</p>
        <Button variant="outline" onClick={() => refetch()}>
          Thử lại
        </Button>
      </div>
    );
  }
  if (!data) return <Loader text="Đang tải..." />;

  const users = data.users.filter((u) => fold(`${u.name} ${u.email}`).includes(fold(q.trim())));
  const selected = data.users.find((u) => u._id === selectedId);

  return (
    <div className="space-y-4 p-1 sm:p-2">
      <Pills
        label="Phân quyền theo"
        options={[
          ["users", "Theo tài khoản"],
          ["groups", "Theo nhóm"],
        ]}
        value={tab}
        onPick={setTab}
      />

      {tab === "groups" ? (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <Pills label="Nhóm" options={GROUPS} value={group} onPick={setGroup} />
          <GroupEditor key={group} group={group} data={data} />
        </section>
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
          <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên / email" aria-label="Tìm tài khoản" className="mb-2" />
            <ul className="max-h-60 overflow-y-auto lg:max-h-[65vh]">
              {users.map((u) => (
                <li key={u._id}>
                  <button
                    type="button"
                    aria-pressed={u._id === selectedId}
                    onClick={() => setSelectedId(u._id)}
                    className={cn("flex w-full items-center gap-2.5 rounded-lg p-2 text-left transition", u._id === selectedId ? "bg-blue-50" : "hover:bg-slate-50")}
                  >
                    <Avatar className="size-9">
                      <AvatarImage src={u.profilePicture} alt="" className="object-cover" />
                      <AvatarFallback>{u.name.charAt(0).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-slate-900">{u.name}</span>
                      <span className="block truncate text-xs text-slate-500">
                        {roleLabel(u.role)}
                        {u.custom && " · quyền riêng"}
                        {u._id === me?._id && " · bạn"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
              {users.length === 0 && <li className="py-6 text-center text-sm text-slate-500">Không tìm thấy tài khoản.</li>}
            </ul>
          </section>
          <section className="min-w-0 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            {selected ? (
              <UserEditor key={selected._id} user={selected} data={data} isMe={selected._id === me?._id} />
            ) : (
              <p className="py-16 text-center text-sm text-slate-500">Chọn một tài khoản để phân quyền.</p>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
