using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Serialization;

namespace WhiteQueenLecturer.Services;

public sealed class LecturerAccount
{
    [JsonPropertyName("employeeId")]
    public string EmployeeId { get; set; } = string.Empty;

    [JsonPropertyName("fullName")]
    public string FullName { get; set; } = string.Empty;

    [JsonPropertyName("email")]
    public string Email { get; set; } = string.Empty;

    [JsonPropertyName("role")]
    public string Role { get; set; } = string.Empty;

    [JsonPropertyName("classId")]
    public string ClassId { get; set; } = "FACULTY";
}

public sealed class LoginResult
{
    public bool Success { get; init; }
    public string Message { get; init; } = string.Empty;
    public LecturerAccount? Account { get; init; }
}

public sealed class FaceLoginResult
{
    public bool Matched { get; init; }
    public bool HasEnrolled { get; init; } = true;
    public double? Distance { get; init; }
    public string Confidence { get; init; } = string.Empty;
    public string Message { get; init; } = string.Empty;
    public LecturerAccount? Account { get; init; }
}

public sealed class ApiClient
{
    public const string BaseUrl = "https://white-queen-attendance.onrender.com";

    private readonly HttpClient _http = new()
    {
        BaseAddress = new Uri(BaseUrl),
        Timeout = TimeSpan.FromSeconds(45)
    };

    private string? _cachedLecturerFacesJson;
    private DateTime _cachedLecturerFacesAt = DateTime.MinValue;

    public async Task WarmUpAsync()
    {
        try
        {
            await Task.WhenAll(
                _http.GetAsync("/api/health"),
                GetLecturerFaceProfilesRawAsync(forceRefresh: true)
            );
        }
        catch
        {
            // Ignore warm-up failure
        }
    }

    public async Task<string> GetLecturerFaceProfilesRawAsync(bool forceRefresh = false)
    {
        if (!forceRefresh && !string.IsNullOrEmpty(_cachedLecturerFacesJson)
            && (DateTime.UtcNow - _cachedLecturerFacesAt).TotalMinutes < 5)
        {
            return _cachedLecturerFacesJson;
        }
        try
        {
            var resp = await _http.GetAsync("/api/students");
            if (!resp.IsSuccessStatusCode)
            {
                return _cachedLecturerFacesJson ?? "[]";
            }
            var body = await resp.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(body);
            if (doc.RootElement.ValueKind != JsonValueKind.Array)
            {
                return _cachedLecturerFacesJson ?? "[]";
            }
            var lecturers = new List<object>();
            foreach (var item in doc.RootElement.EnumerateArray())
            {
                var role = item.TryGetProperty("role", out var rEl) ? rEl.GetString() ?? "student" : "student";
                if (!string.Equals(role, "lecturer", StringComparison.OrdinalIgnoreCase)) continue;
                if (!item.TryGetProperty("descriptors", out var dEl) || dEl.ValueKind != JsonValueKind.Array || dEl.GetArrayLength() == 0) continue;

                var id = item.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? string.Empty : string.Empty;
                var name = item.TryGetProperty("name", out var nEl) ? nEl.GetString() ?? string.Empty : string.Empty;
                var email = item.TryGetProperty("email", out var eEl) ? eEl.GetString() ?? string.Empty : string.Empty;
                var classId = item.TryGetProperty("classId", out var cEl) ? cEl.GetString() ?? "FACULTY" : "FACULTY";
                var descriptors = JsonSerializer.Deserialize<double[][]>(dEl.GetRawText()) ?? Array.Empty<double[]>();
                if (descriptors.Length == 0) continue;

                lecturers.Add(new
                {
                    employeeId = id,
                    fullName = name,
                    email,
                    role = "lecturer",
                    classId,
                    descriptors
                });
            }
            _cachedLecturerFacesJson = JsonSerializer.Serialize(lecturers);
            _cachedLecturerFacesAt = DateTime.UtcNow;
            return _cachedLecturerFacesJson;
        }
        catch
        {
            return _cachedLecturerFacesJson ?? "[]";
        }
    }

    public async Task<LoginResult> LoginLecturerAsync(string identifier, string password)
    {
        try
        {
            var response = await _http.PostAsJsonAsync("/api/auth/login", new
            {
                identifier,
                password
            });

            var json = await response.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            var ok = root.TryGetProperty("success", out var successEl) && successEl.GetBoolean();
            if (!ok)
            {
                var errMsg = root.TryGetProperty("message", out var msgEl)
                    ? msgEl.GetString() ?? "Đăng nhập thất bại."
                    : "Đăng nhập thất bại.";
                return new LoginResult { Success = false, Message = errMsg };
            }

            if (!root.TryGetProperty("account", out var accEl))
            {
                return new LoginResult { Success = false, Message = "Phản hồi máy chủ không hợp lệ." };
            }

            var account = JsonSerializer.Deserialize<LecturerAccount>(accEl.GetRawText());
            if (account is null)
            {
                return new LoginResult { Success = false, Message = "Không đọc được thông tin tài khoản." };
            }

            if (!string.Equals(account.Role, "lecturer", StringComparison.OrdinalIgnoreCase))
            {
                return new LoginResult
                {
                    Success = false,
                    Message = "Tài khoản này thuộc vai trò Sinh viên. Phần mềm Desktop chỉ dành cho Giảng viên."
                };
            }

            return new LoginResult
            {
                Success = true,
                Message = $"Chào mừng {account.FullName}!",
                Account = account
            };
        }
        catch (TaskCanceledException)
        {
            return new LoginResult
            {
                Success = false,
                Message = "Kết nối tới máy chủ Render quá thời gian chờ. Vui lòng thử lại."
            };
        }
        catch (Exception ex)
        {
            return new LoginResult
            {
                Success = false,
                Message = $"Không thể kết nối máy chủ: {ex.Message}"
            };
        }
    }

    public async Task<FaceLoginResult> FaceLoginLecturerAsync(double[] descriptor, double maxDistance = 0.62)
    {
        try
        {
            var response = await _http.PostAsJsonAsync("/api/auth/face-login", new
            {
                descriptor,
                maxDistance,
                requiredRole = "lecturer"
            });

            var json = await response.Content.ReadAsStringAsync();
            using var doc = JsonDocument.Parse(json);
            var root = doc.RootElement;

            var matched = root.TryGetProperty("matched", out var mEl) && mEl.GetBoolean();
            var hasEnrolled = !root.TryGetProperty("hasEnrolled", out var hEl) || hEl.GetBoolean();
            double? distance = root.TryGetProperty("distance", out var dEl) && dEl.ValueKind == JsonValueKind.Number
                ? dEl.GetDouble()
                : null;

            if (!matched || !root.TryGetProperty("account", out var accEl))
            {
                // Diagnostic check: see if face belongs to a Student account so we can show a clear message
                try
                {
                    var anyResp = await _http.PostAsJsonAsync("/api/auth/face-login", new
                    {
                        descriptor,
                        maxDistance
                    });
                    var anyJson = await anyResp.Content.ReadAsStringAsync();
                    using var anyDoc = JsonDocument.Parse(anyJson);
                    var anyRoot = anyDoc.RootElement;
                    if (anyRoot.TryGetProperty("matched", out var amEl) && amEl.GetBoolean()
                        && anyRoot.TryGetProperty("account", out var anyAcc))
                    {
                        var stuName = anyAcc.TryGetProperty("fullName", out var snEl) ? snEl.GetString() ?? string.Empty : string.Empty;
                        var stuId = anyAcc.TryGetProperty("id", out var siEl) ? siEl.GetString() ?? string.Empty : string.Empty;
                        var stuRole = anyAcc.TryGetProperty("role", out var srEl) ? srEl.GetString() ?? "student" : "student";
                        double? stuDist = anyRoot.TryGetProperty("distance", out var sdEl) && sdEl.ValueKind == JsonValueKind.Number
                            ? sdEl.GetDouble()
                            : distance;
                        if (!string.Equals(stuRole, "lecturer", StringComparison.OrdinalIgnoreCase))
                        {
                            return new FaceLoginResult
                            {
                                Matched = false,
                                HasEnrolled = true,
                                Distance = stuDist,
                                Message = $"Khuôn mặt khớp sinh viên {stuName} ({stuId}). Phần mềm Desktop chỉ dành cho Giảng viên."
                            };
                        }
                    }
                }
                catch
                {
                    // Fall back to default message
                }

                return new FaceLoginResult
                {
                    Matched = false,
                    HasEnrolled = hasEnrolled,
                    Distance = distance,
                    Message = hasEnrolled
                        ? "Chưa khớp dữ liệu khuôn mặt Giảng viên — giữ yên khuôn mặt & đủ sáng."
                        : "Chưa có dữ liệu khuôn mặt Giảng viên nào được đăng ký trên hệ thống."
                };
            }

            var confidence = root.TryGetProperty("confidence", out var cEl)
                ? cEl.GetString() ?? "94.8%"
                : "94.8%";

            var id = accEl.TryGetProperty("id", out var idEl) ? idEl.GetString() ?? string.Empty : string.Empty;
            var fullName = accEl.TryGetProperty("fullName", out var fnEl) ? fnEl.GetString() ?? string.Empty : string.Empty;
            var email = accEl.TryGetProperty("email", out var emEl) ? emEl.GetString() ?? string.Empty : string.Empty;
            var role = accEl.TryGetProperty("role", out var rEl) ? rEl.GetString() ?? "student" : "student";
            var classId = accEl.TryGetProperty("classId", out var clEl) ? clEl.GetString() ?? "FACULTY" : "FACULTY";

            if (!string.Equals(role, "lecturer", StringComparison.OrdinalIgnoreCase))
            {
                return new FaceLoginResult
                {
                    Matched = false,
                    HasEnrolled = true,
                    Distance = distance,
                    Message = $"Khuôn mặt khớp sinh viên {fullName} ({id}). Phần mềm Desktop chỉ dành cho Giảng viên."
                };
            }

            return new FaceLoginResult
            {
                Matched = true,
                HasEnrolled = true,
                Distance = distance,
                Confidence = confidence,
                Message = $"Xác thực khuôn mặt thành công ({confidence})!",
                Account = new LecturerAccount
                {
                    EmployeeId = id,
                    FullName = fullName,
                    Email = email,
                    Role = role,
                    ClassId = classId
                }
            };
        }
        catch (Exception ex)
        {
            return new FaceLoginResult
            {
                Matched = false,
                HasEnrolled = true,
                Message = $"Lỗi kết nối máy chủ: {ex.Message}"
            };
        }
    }

    public async Task<(bool Ok, string Json)> GetLecturerClassesRawAsync(string lecturerId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/lecturers/{Uri.EscapeDataString(lecturerId)}/classes");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> GetLecturerAttendanceRawAsync(string lecturerId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/lecturers/{Uri.EscapeDataString(lecturerId)}/attendance-summary");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{\"todaySessions\":0,\"logs\":[]}" : body);
        }
        catch
        {
            return (false, "{\"todaySessions\":0,\"logs\":[]}");
        }
    }

    public async Task<(bool Ok, string Json)> GetLecturerAttendanceSessionsRawAsync(string lecturerId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/lecturers/{Uri.EscapeDataString(lecturerId)}/attendance-sessions");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch
        {
            return (false, "[]");
        }
    }

    public async Task<(bool Ok, string Json)> GetAttendanceSessionDetailRawAsync(string sessionId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/attendance/sessions/{Uri.EscapeDataString(sessionId)}");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> DeleteAttendanceSessionRawAsync(string sessionId)
    {
        try
        {
            var resp = await _http.DeleteAsync($"/api/attendance/sessions/{Uri.EscapeDataString(sessionId)}");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> CreateClassRawAsync(
        string lecturerId,
        string className,
        string joinCode,
        string semester,
        string scheduleText,
        string roomText,
        string[] studentIds,
        int expectedTotal = 0,
        object[]? rosterEntries = null)
    {
        try
        {
            var resp = await _http.PostAsJsonAsync("/api/classes", new
            {
                lecturerId,
                className,
                joinCode = string.IsNullOrWhiteSpace(joinCode) ? null : joinCode,
                semester = string.IsNullOrWhiteSpace(semester) ? "HK1 2025-2026" : semester,
                scheduleText,
                roomText,
                studentIds,
                expectedTotal,
                rosterEntries = rosterEntries ?? Array.Empty<object>()
            });
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> LookupStudentsRawAsync(string[] studentIds)
    {
        try
        {
            var resp = await _http.PostAsJsonAsync("/api/students/lookup", new { studentIds });
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> DeleteClassAsync(string classId)
    {
        try
        {
            var resp = await _http.DeleteAsync($"/api/classes/{Uri.EscapeDataString(classId)}");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> GetClassStudentsRawAsync(string classId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/classes/{Uri.EscapeDataString(classId)}/students");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> GetClassFaceDescriptorsRawAsync(string classId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/classes/{Uri.EscapeDataString(classId)}/face-descriptors");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> GetClassAttendanceLogsRawAsync(string classId)
    {
        try
        {
            var resp = await _http.GetAsync($"/api/attendance?classId={Uri.EscapeDataString(classId)}");
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "[]" : body);
        }
        catch
        {
            return (false, "[]");
        }
    }

    public async Task<(bool Ok, string Json)> RecordAttendanceRawAsync(
        string studentId,
        string studentName,
        string classId,
        string confidence,
        string? avatar,
        string device)
    {
        try
        {
            var resp = await _http.PostAsJsonAsync("/api/attendance", new
            {
                studentId,
                studentName,
                classId,
                confidence,
                avatar,
                device
            });
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    public async Task<(bool Ok, string Json)> SaveAttendanceSessionRawAsync(JsonElement sessionPayload)
    {
        try
        {
            var resp = await _http.PostAsJsonAsync("/api/attendance/sessions", sessionPayload);
            var body = await resp.Content.ReadAsStringAsync();
            return (resp.IsSuccessStatusCode, string.IsNullOrWhiteSpace(body) ? "{}" : body);
        }
        catch (Exception ex)
        {
            return (false, JsonSerializer.Serialize(new { detail = ex.Message }));
        }
    }

    private static readonly HttpClient _ttsHttp = new() { Timeout = TimeSpan.FromSeconds(5) };

    public async Task<string?> FetchVietnameseTtsBase64Async(string text)
    {
        try
        {
            var url = $"https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=vi&q={Uri.EscapeDataString(text)}";
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.TryAddWithoutValidation("User-Agent", "Mozilla/5.0 (Windows NT 10.0; Win64; x64)");
            using var resp = await _ttsHttp.SendAsync(req);
            if (!resp.IsSuccessStatusCode) return null;
            var bytes = await resp.Content.ReadAsByteArrayAsync();
            return Convert.ToBase64String(bytes);
        }
        catch
        {
            return null;
        }
    }
}

