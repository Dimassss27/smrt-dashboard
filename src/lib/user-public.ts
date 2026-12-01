export const publicUserSelect = {
  id: true,
  name: true,
  role: true,
  active: true,
  createdAt: true,
  roleRef: { select: { division: true } },
} as const;

type PublicRow = {
  id: string; name: string; role: string; active: boolean; createdAt: Date;
  roleRef: { division: string };
};

// Divisi diambil dari tabel app_role, bukan disimpan per user.
export function toPublicUser({ roleRef, ...rest }: PublicRow) {
  return { ...rest, division: roleRef.division };
}
