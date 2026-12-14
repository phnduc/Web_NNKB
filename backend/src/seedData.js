export const CATEGORY_ORDER = [
  'Americano',
  'Espresso',
  'Cà Phê Phin',
  'Cold Brew',
  'Matcha',
  'Frappe',
  'Trà Sữa',
  'Trà Trái Cây',
  'Topping',
  'Bánh Ngọt',
  'Bánh Mặn'
];

export const SEED_PRODUCTS = [
  // 8 món nền có sẵn
  { name: 'Cà Phê Muối', category: 'Cà Phê Phin', description: 'Sự kết hợp hoàn hảo giữa lớp kem muối béo ngậy và cà phê đậm đà.', price: 2000, imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80' },
  { name: 'Bạc Xỉu Bọt Biển', category: 'Cà Phê Phin', description: 'Nhiều sữa, ít cà phê, phủ lớp bọt biển mịn màng, ngọt ngào dễ chịu.', price: 2000, imageUrl: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80' },
  { name: 'Espresso Nguyên Bản', category: 'Espresso', description: 'Chiết xuất tinh túy từ hạt Arabica Cầu Đất, đánh thức mọi giác quan.', price: 40000, imageUrl: 'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=800&q=80' },
  { name: 'Cold Brew Cam Sả', category: 'Cold Brew', description: 'Cà phê ủ lạnh thanh mát, kết hợp cùng hương cam sả giải nhiệt mùa hè.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80' },
  { name: 'Trà Đào Cam Sả', category: 'Trà Trái Cây', description: 'Giải nhiệt tức thì với trà đào ngọt thanh, cam tươi và sả thơm nồng.', price: 45000, imageUrl: 'https://images.unsplash.com/photo-1499638673689-79a0b5115d87?auto=format&fit=crop&w=800&q=80' },
  { name: 'Trà Sữa Trân Châu', category: 'Trà Sữa', description: 'Trà sữa hồng trà đậm vị, kết hợp cùng trân châu đen dai giòn sần sật.', price: 40000, imageUrl: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=800&q=80' },
  { name: 'Bánh Croissant Bơ', category: 'Bánh Mặn', description: 'Bánh sừng bò ngàn lớp thơm lừng mùi bơ Pháp, nướng nóng hổi.', price: 30000, imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80' },
  { name: 'Bánh Tiramisu Ý', category: 'Bánh Ngọt', description: 'Bánh ngọt mềm mịn với hương cà phê đậm đà và phô mai béo ngậy.', price: 45000, imageUrl: 'https://images.unsplash.com/photo-1571115177098-24ec42ed204d?auto=format&fit=crop&w=800&q=80&v=4' },

  // 1. Americano
  { name: 'Americano Classic', category: 'Americano', description: 'Chiết xuất Espresso đậm vừa kết hợp nước tinh khiết, hậu vị thanh dịu chuẩn vị cà phê máy.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1551030173-122aabc4489c?auto=format&fit=crop&w=800&q=80' },
  { name: 'Americano Yuzu', category: 'Americano', description: 'Sự giao hòa mới lạ giữa Americano thanh nhẹ và hương quýt Yuzu Nhật Bản chua ngọt sảng khoái.', price: 59000, imageUrl: 'https://images.unsplash.com/photo-1461023058943-07fcbe16d735?auto=format&fit=crop&w=800&q=80' },
  { name: 'Ethiopia Americano', category: 'Americano', description: 'Cà phê hạt Ethiopia rang sáng mang nốt hương hoa quả nhiệt đới thanh tao, dễ chịu.', price: 45000, imageUrl: 'https://images.unsplash.com/photo-1509042239860-f550ce710b93?auto=format&fit=crop&w=800&q=80' },

  // 2. Espresso
  { name: 'Espresso Đá', category: 'Espresso', description: 'Shot Espresso đậm đặc chiết xuất áp suất cao trên đá lạnh, đánh thức năng lượng tức thì.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1510591509098-f4fdc6d0ff04?auto=format&fit=crop&w=800&q=80' },
  { name: 'Cappuccino Nóng', category: 'Espresso', description: 'Cân bằng hoàn hảo giữa Espresso nguyên chất, sữa nóng và lớp bọt sữa dày mịn màng.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1534778101976-62847782c213?auto=format&fit=crop&w=800&q=80' },
  { name: 'Caramel Macchiato', category: 'Espresso', description: 'Espresso đậm vị quyện cùng sữa tươi thơm béo và sốt caramel ngọt dịu đặc trưng.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1485808191679-5f86510681a2?auto=format&fit=crop&w=800&q=80' },
  { name: 'Latte Hạnh Nhân', category: 'Espresso', description: 'Latte mềm mượt hòa quyện cùng hương hạnh nhân nướng bùi thơm hấp dẫn.', price: 59000, imageUrl: 'https://images.unsplash.com/photo-1541167760496-1628856ab772?auto=format&fit=crop&w=800&q=80' },

  // 3. Cà Phê Phin
  { name: 'Cà Phê Đen Đá', category: 'Cà Phê Phin', description: 'Cà phê phin truyền thống Việt Nam đậm vị, hậu vị ngọt nhẹ và hương thơm nồng nàn.', price: 35000, imageUrl: 'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80' },
  { name: 'Cà Phê Sữa Đá', category: 'Cà Phê Phin', description: 'Cà phê phin đậm đà hòa quyện sữa đặc béo ngậy, thức uống quen thuộc mỗi sáng.', price: 39000, imageUrl: 'https://images.unsplash.com/photo-1517701550927-30cf4ba1dba5?auto=format&fit=crop&w=800&q=80' },
  { name: 'Bạc Xỉu Foam Dừa', category: 'Cà Phê Phin', description: 'Bạc xỉu ngọt dịu phủ lớp foam dừa béo thơm bồng bềnh cực cuốn.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1572442388796-11668a67e53d?auto=format&fit=crop&w=800&q=80' },

  // 4. Cold Brew
  { name: 'Cold Brew Truyền Thống', category: 'Cold Brew', description: 'Cà phê ủ lạnh suốt 24 giờ cho vị êm mượt, ít đắng và hương thơm trái cây tinh tế.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1517701604599-bb29b565090c?auto=format&fit=crop&w=800&q=80' },
  { name: 'Cold Brew Kim Quất', category: 'Cold Brew', description: 'Cà phê ủ lạnh mát rượi kết hợp nước cốt kim quất chua thanh giải nhiệt tức thì.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1513558161293-cdaf765ed2fd?auto=format&fit=crop&w=800&q=80' },

  // 5. Matcha
  { name: 'Matcha Latte Tây Bắc', category: 'Matcha', description: 'Bột trà xanh Tây Bắc thanh dịu kết hợp sữa tươi béo nhẹ, dễ uống mỗi ngày.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=800&q=80' },
  { name: 'Matcha Latte Kyoto', category: 'Matcha', description: 'Matcha thượng hạng chuẩn vị Nhật Bản đậm trà, mượt mà cùng sữa tươi thanh mát.', price: 62000, imageUrl: 'https://images.unsplash.com/photo-1536256263959-770b48d82b0a?auto=format&fit=crop&w=800&q=80' },
  { name: 'Coco Matcha Foam', category: 'Matcha', description: 'Nước dừa tươi ngọt mát phủ lớp kem matcha béo mịn đầy lôi cuốn.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1582793988951-9aed5509eb97?auto=format&fit=crop&w=800&q=80' },

  // 6. Frappe
  { name: 'Frappe Choco Chip', category: 'Frappe', description: 'Sô-cô-la đá xay sánh mịn kết hợp hạt choco chip giòn rụm và lớp kem tươi béo ngậy.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1572490122747-3968b75cc699?auto=format&fit=crop&w=800&q=80' },
  { name: 'Frappe Matcha Tây Bắc', category: 'Frappe', description: 'Matcha đá xay mát lạnh thơm lừng vị trà xanh, phủ kem tươi mềm mịn.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1515823064-d6e0c04616a7?auto=format&fit=crop&w=800&q=80' },
  { name: 'Mocha Frappe', category: 'Frappe', description: 'Sự kết hợp đậm đà giữa cà phê Espresso, sốt sô-cô-la và đá xay mịn mát.', price: 75000, imageUrl: 'https://images.unsplash.com/photo-1577805947697-89e18249d767?auto=format&fit=crop&w=800&q=80' },

  // 7. Trà Sữa
  { name: 'Shan Sữa Truyền Thống', category: 'Trà Sữa', description: 'Trà Shan Tuyết cổ thụ ủ đậm hòa quyện sữa béo thanh, hậu vị ngọt sâu.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=800&q=80' },
  { name: 'Shan Sữa Khói Hoàng Kim', category: 'Trà Sữa', description: 'Trà Shan khói thơm đặc trưng dùng kèm trân châu hoàng kim dẻo dai ngọt dịu.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1525803377221-4f6ccdaa5133?auto=format&fit=crop&w=800&q=80' },
  { name: 'Trà Shan Latte Sương Sáo', category: 'Trà Sữa', description: 'Trà sữa Shan thanh mát kết hợp thạch sương sáo mềm mịn giải nhiệt.', price: 65000, imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=800&q=80' },

  // 8. Trà Trái Cây
  { name: 'Hi-Tea Vải', category: 'Trà Trái Cây', description: 'Trà hoa Hibiscus chua nhẹ kết hợp trái vải ngọt thanh, giàu vitamin và không caffeine.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1556679343-c7306c1976bc?auto=format&fit=crop&w=800&q=80' },
  { name: 'Hi-Tea Đào', category: 'Trà Trái Cây', description: 'Nền trà hoa Hibiscus đỏ rực hòa cùng đào miếng giòn ngọt sảng khoái.', price: 49000, imageUrl: 'https://images.unsplash.com/photo-1499638673689-79a0b5115d87?auto=format&fit=crop&w=800&q=80' },
  { name: 'Trà Lài Nhãn Sen', category: 'Trà Trái Cây', description: 'Trà hoa lài thanh tao kết hợp nhãn tươi ngọt mọng và hạt sen bùi thơm.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1563822249548-9a72b6353cd1?auto=format&fit=crop&w=800&q=80' },

  // 9. Topping
  { name: 'Topping Kem Phô Mai Macchiato', category: 'Topping', description: 'Lớp kem phô mai mặn ngọt béo ngậy, hoàn hảo khi thêm vào trà sữa và trà trái cây.', price: 10000, imageUrl: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80' },
  { name: 'Topping Trân Châu Hoàng Kim', category: 'Topping', description: 'Trân châu hoàng kim nấu đường nâu dẻo mềm, ngọt thơm vừa phải.', price: 10000, imageUrl: 'https://images.unsplash.com/photo-1558857563-b371033873b8?auto=format&fit=crop&w=800&q=80' },
  { name: 'Topping Sương Sáo', category: 'Topping', description: 'Thạch sương sáo thảo mộc mát lành, mềm giòn thanh vị.', price: 10000, imageUrl: 'https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=800&q=80' },
  { name: 'Topping Thạch Cà Phê', category: 'Topping', description: 'Thạch cà phê dai giòn đậm hương, tăng thêm trải nghiệm cho đồ uống.', price: 10000, imageUrl: 'https://images.unsplash.com/photo-1514432324607-a09d9b4aefdd?auto=format&fit=crop&w=800&q=80' },

  // 10. Bánh Ngọt
  { name: 'Mochi Kem Trà Sữa Trân Châu', category: 'Bánh Ngọt', description: 'Vỏ bánh mochi dẻo mịn bọc nhân kem trà sữa béo thơm mát lạnh.', price: 19000, imageUrl: 'https://images.unsplash.com/photo-1563805042-7684c019e1cb?auto=format&fit=crop&w=800&q=80' },
  { name: 'Mousse Gấu Chocolate', category: 'Bánh Ngọt', description: 'Bánh mousse sô-cô-la tan chảy đậm vị cacao, tạo hình dễ thương.', price: 39000, imageUrl: 'https://images.unsplash.com/photo-1578985545062-69928b1d9587?auto=format&fit=crop&w=800&q=80' },
  { name: 'Burnt Cheesecake', category: 'Bánh Ngọt', description: 'Bánh phô mai cháy xém mặt kiểu Basque mềm ẩm, béo ngậy tan trong miệng.', price: 55000, imageUrl: 'https://images.unsplash.com/photo-1533134242443-d4fd215305ad?auto=format&fit=crop&w=800&q=80' },

  // 11. Bánh Mặn
  { name: 'Bánh Mì Que Pate Cột Đèn', category: 'Bánh Mặn', description: 'Bánh mì que nướng giòn rụm kẹp pate béo thơm đặc sản Hải Phòng.', price: 19000, imageUrl: 'https://images.unsplash.com/photo-1509440159596-0249088772ff?auto=format&fit=crop&w=800&q=80' },
  { name: 'Bánh Mì Que Chà Bông Phô Mai', category: 'Bánh Mặn', description: 'Bánh mì que nóng giòn kết hợp chà bông đậm đà và xốt phô mai bơ cay.', price: 22000, imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80' },
  { name: 'Croissant Trứng Muối', category: 'Bánh Mặn', description: 'Bánh sừng bò ngàn lớp giòn xốp quyện nhân xốt trứng muối tan chảy béo mặn.', price: 45000, imageUrl: 'https://images.unsplash.com/photo-1555507036-ab1f4038808a?auto=format&fit=crop&w=800&q=80' }
];

export const SEED_TABLES = [
  { tableNumber: 'B01', name: 'Bàn 01 - Cửa Sổ Nắng', capacity: 2, area: 'Tầng 1 · Cửa sổ', isActive: 1 },
  { tableNumber: 'B02', name: 'Bàn 02 - Góc Espresso', capacity: 2, area: 'Tầng 1 · Cửa sổ', isActive: 1 },
  { tableNumber: 'B03', name: 'Bàn 03 - Sân Vườn Xanh', capacity: 2, area: 'Tầng 1 · Sân vườn', isActive: 1 },
  { tableNumber: 'B04', name: 'Bàn 04 - Góc Sách Yên Tĩnh', capacity: 2, area: 'Tầng 2 · Yên tĩnh', isActive: 1 },
  { tableNumber: 'B05', name: 'Bàn 05 - Quầy Bar Trung Tâm', capacity: 4, area: 'Tầng 1 · Sảnh chính', isActive: 1 },
  { tableNumber: 'B06', name: 'Bàn 06 - Sân Vườn Mát', capacity: 4, area: 'Tầng 1 · Sân vườn', isActive: 1 },
  { tableNumber: 'B07', name: 'Bàn 07 - Ban Công Nắng', capacity: 4, area: 'Tầng 2 · Ban công', isActive: 1 },
  { tableNumber: 'B08', name: 'Bàn 08 - Sofa Làm Việc', capacity: 4, area: 'Tầng 2 · Yên tĩnh', isActive: 1 },
  { tableNumber: 'B09', name: 'Bàn 09 - Gia Đình Nhỏ', capacity: 6, area: 'Tầng 1 · Sảnh chính', isActive: 1 },
  { tableNumber: 'B10', name: 'Bàn 10 - Ban Công Rộng', capacity: 6, area: 'Tầng 2 · Ban công', isActive: 1 },
  { tableNumber: 'B11', name: 'Bàn 11 - Phòng Họp Nhóm A', capacity: 8, area: 'Tầng 2 · Không gian nhóm', isActive: 1 },
  { tableNumber: 'B12', name: 'Bàn 12 - Phòng Họp Nhóm B', capacity: 8, area: 'Tầng 2 · Không gian nhóm', isActive: 1 }
];

export const SEED_USERS = [
  { fullName: 'Coffee Lover', email: 'demo@cafenang.vn', password: 'Customer@Nang2026!', role: 'Customer' },
  { fullName: 'Barista Cà Phê Nắng', email: 'staff@cafenang.vn', password: 'Staff@CafeNang2026!', role: 'Staff' },
  { fullName: 'Admin Cà Phê Nắng', email: 'admin@cafenang.vn', password: 'Admin@CafeNang2026!', role: 'Admin' }
];

export function buildMemberVouchers(totalOrdersCount, totalSpent) {
  return [
    {
      code: 'NANGWELCOME20',
      title: 'Giảm 20% đơn đầu tiên',
      description: 'Áp dụng cho mọi đồ uống Cà Phê Phin, Espresso, Cold Brew và Trà Trái Cây.',
      minOrder: 'Đơn từ 40.000 ₫',
      expiry: '31/12/2026',
      isEligible: true
    },
    {
      code: 'VNPAY15K',
      title: 'Giảm thẳng 15.000 ₫ qua VNPay',
      description: 'Dành riêng cho khách thanh toán qua cổng VNPay an toàn có chữ ký HMAC-SHA512.',
      minOrder: 'Đơn từ 70.000 ₫',
      expiry: '31/12/2026',
      isEligible: true
    },
    {
      code: 'FREESHIPNANG',
      title: 'Miễn phí giao hàng nội thành',
      description: 'Giao nóng hổi trong 30 phút quanh khu vực Hoàng Quốc Việt & Cầu Giấy.',
      minOrder: 'Đơn từ 90.000 ₫',
      expiry: '31/12/2026',
      isEligible: true
    },
    {
      code: 'VIPHATNANG30',
      title: 'Đặc quyền Thành viên Bạc · Giảm 30%',
      description: 'Mở khóa tự động khi đạt từ 3 đơn hàng hoặc tổng chi tiêu từ 200.000 ₫.',
      minOrder: 'Tối đa 50.000 ₫',
      expiry: '31/12/2026',
      isEligible: totalOrdersCount >= 3 || totalSpent >= 200000
    }
  ];
}
