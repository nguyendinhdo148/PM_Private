// Đọc dữ liệu máy chấm công MITACO trực tiếp từ SQL Server (đăng nhập Windows). Chỉ ĐỌC.
// Chỉ chạy được khi backend chạy trên máy có SQL Server (máy local). Trên Render không có
// thư viện msnodesqlv8 / không thấy SQL Server -> trả lỗi SqlUnavailableError.

export class SqlUnavailableError extends Error {}

let sqlModule;
let poolPromise;

async function getSql() {
  if (!sqlModule) {
    try {
      sqlModule = (await import("mssql/msnodesqlv8.js")).default;
    } catch {
      throw new SqlUnavailableError("Máy chủ này không có thư viện đọc SQL Server (msnodesqlv8).");
    }
  }
  return sqlModule;
}

async function getPool() {
  const sql = await getSql();
  const server = process.env.MITACO_SQL_SERVER || "localhost\\SQLEXPRESS01";
  if (!poolPromise) {
    poolPromise = new sql.ConnectionPool({
      server,
      database: process.env.MITACO_SQL_DATABASE || "MITACOSQL",
      driver: "msnodesqlv8",
      options: { trustedConnection: true, trustServerCertificate: true },
      connectionTimeout: 8000,
    })
      .connect()
      .catch((e) => {
        poolPromise = null;
        console.error("MITACO SQL:", e.message);
        throw new SqlUnavailableError(`Không kết nối được SQL Server ${server}.`);
      });
  }
  return { sql, pool: await poolPromise };
}

const str = (v) => (v == null ? "" : String(v).trim());

/** Nhân viên + lần chấm có ID > afterId. Giờ chấm là giờ máy chấm công (driver gắn nhãn UTC). */
export async function readMitaco(afterId = 0) {
  const { sql, pool } = await getPool();
  const [nv, ck] = await Promise.all([
    pool.request().query("SELECT MaChamCong, MaNhanVien, TenNhanVien FROM NHANVIEN WHERE MaChamCong IS NOT NULL"),
    pool
      .request()
      .input("afterId", sql.Int, afterId)
      .query("SELECT ID, MaChamCong, GioCham, KieuCham, NguonCham, TenMay FROM CheckInOut WHERE ID > @afterId ORDER BY ID"),
  ]);
  return {
    employees: nv.recordset
      .filter((x) => Number.isFinite(Number(x.MaChamCong)))
      .map((x) => ({ maChamCong: Number(x.MaChamCong), maNhanVien: str(x.MaNhanVien), tenNhanVien: str(x.TenNhanVien) })),
    punches: ck.recordset
      .filter((x) => x.GioCham && Number.isFinite(Number(x.MaChamCong)))
      .map((x) => ({
        id: x.ID,
        maChamCong: Number(x.MaChamCong),
        gioCham: x.GioCham.toISOString(),
        kieuCham: str(x.KieuCham),
        nguonCham: str(x.NguonCham),
        tenMay: str(x.TenMay),
      })),
  };
}
