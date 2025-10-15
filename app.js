
    const FIREBASE_API_KEY = "AIzaSyBp35ryCYF01yK3J8CBPjAWHX5j1rORvmo";
    const FIREBASE_PROJECT_ID = "onlineshopping-386c6";
    const AUTH_URL = "https://identitytoolkit.googleapis.com/v1";
    const FIRESTORE_URL = `https://firestore.googleapis.com/v1/projects/${FIREBASE_PROJECT_ID}/databases/(default)/documents`;

    let firebaseUser = null;
    let firebaseIdToken = null;
    let cart = [];
    let productImageBase64 = null;
    let currentOrderDetails = {};
    let selectedCategory = null;
    let allProducts = [];
    let isAdmin = false;
    let currentPage = 1;
    let productsPerPage = 5;

    // Firebase Functions
    async function googleSignIn(idToken) {
      const resp = await fetch(`${AUTH_URL}/accounts:signInWithIdp?key=${FIREBASE_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          postBody: `id_token=${idToken}&providerId=google.com`,
          requestUri: window.location.origin,
          returnIdpCredential: true,
          returnSecureToken: true
        }),
      });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "Firebase signInWithIdp failed");
      return data;
    }

    async function getProducts() {
      const resp = await fetch(`${FIRESTORE_URL}/products`);
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "getProducts failed");
      return data;
    }

    async function addProduct(idToken, productObj) {
      function wrap(val) {
        if (typeof val === "string") return { stringValue: val };
        if (typeof val === "number") return { doubleValue: val };
        return { stringValue: String(val) };
      }
      const body = { fields: {
        title: wrap(productObj.title),
        description: wrap(productObj.description),
        price: wrap(productObj.price),
        inventory: wrap(productObj.inventory || 0),
        category: wrap(productObj.category || "smartphones"),
        rating: wrap(productObj.rating || 4.5)
      }};
      
      if (productObj.image) {
        body.fields.image = wrap(productObj.image);
      }
      
      const url = `${FIRESTORE_URL}/products?access_token=${idToken}`;
      const resp = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "addProduct failed");
      return data;
    }

    async function updateProduct(idToken, docName, productObj) {
      function wrap(val) {
        if (typeof val === "string") return { stringValue: val };
        if (typeof val === "number") return { doubleValue: val };
        return { stringValue: String(val) };
      }
      const body = { fields: {
        title: wrap(productObj.title),
        description: wrap(productObj.description),
        price: wrap(productObj.price),
        inventory: wrap(productObj.inventory),
        category: wrap(productObj.category),
        rating: wrap(productObj.rating)
      }};
      const url = `${FIRESTORE_URL}/products/${docName}?updateMask.fieldPaths=title&updateMask.fieldPaths=description&updateMask.fieldPaths=price&updateMask.fieldPaths=inventory&updateMask.fieldPaths=category&updateMask.fieldPaths=rating&access_token=${idToken}`;
      const resp = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "updateProduct failed");
      return data;
    }

    async function deleteProduct(idToken, docName) {
      const url = `${FIRESTORE_URL}/products/${docName}?access_token=${idToken}`;
      const resp = await fetch(url, { method: "DELETE" });
      if (!resp.ok) {
        const data = await resp.json();
        throw new Error(data.error?.message || "deleteProduct failed");
      }
      return true;
    }

    async function saveCart(idToken, userId, cartItems) {
      const body = { fields: {
        items: { 
          arrayValue: { values: cartItems.map(item => ({
            mapValue: { fields: {
              docName: { stringValue: item.docName },
              title: { stringValue: item.title },
              desc: { stringValue: item.desc || "" },
              price: { doubleValue: item.price },
              quantity: { integerValue: item.quantity },
              imageUrl: { stringValue: item.imageUrl || "" }
            }}
          })) }
        }
      }};
      const url = `${FIRESTORE_URL}/carts/${userId}?access_token=${idToken}`;
      const resp = await fetch(url, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "saveCart failed");
      return data;
    }

    async function getCart(userId) {
      const resp = await fetch(`${FIRESTORE_URL}/carts/${userId}`);
      const data = await resp.json();
      if (!resp.ok) return { items: [] };
      const items = data.fields.items?.arrayValue?.values?.map(v => ({
        docName: v.mapValue.fields.docName.stringValue,
        title: v.mapValue.fields.title.stringValue,
        desc: v.mapValue.fields.desc?.stringValue || "",
        price: v.mapValue.fields.price.doubleValue,
        quantity: parseInt(v.mapValue.fields.quantity.integerValue, 10),
        imageUrl: v.mapValue.fields.imageUrl?.stringValue || ""
      })) || [];
      return { items };
    }

    async function saveOrder(idToken, userId, orderData) {
      const body = { fields: {
        userId: { stringValue: userId },
        items: { 
          arrayValue: { values: orderData.items.map(item => ({
            mapValue: { fields: {
              title: { stringValue: item.title },
              price: { doubleValue: item.price },
              quantity: { integerValue: item.quantity },
              imageUrl: { stringValue: item.imageUrl || "" }
            }}
          })) }
        },
        total: { doubleValue: orderData.total },
        customerName: { stringValue: orderData.customerName },
        mobile: { stringValue: orderData.mobile },
        address: { stringValue: orderData.address },
        paymentMethod: { stringValue: orderData.paymentMethod },
        status: { stringValue: "pending" },
        orderDate: { stringValue: new Date().toISOString() }
      }};
      const url = `${FIRESTORE_URL}/orders?access_token=${idToken}`;
      const resp = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const data = await resp.json();
      if (!resp.ok) throw new Error(data.error?.message || "saveOrder failed");
      return data;
    }

    async function getOrders(userId) {
      const resp = await fetch(`${FIRESTORE_URL}/orders`);
      const data = await resp.json();
      if (!resp.ok) return [];
      
      if (!data.documents) return [];
      
      const orders = data.documents
        .filter(doc => doc.fields.userId?.stringValue === userId)
        .map(doc => ({
          id: doc.name.split("/").pop(),
          items: doc.fields.items?.arrayValue?.values?.map(v => ({
            title: v.mapValue.fields.title.stringValue,
            price: v.mapValue.fields.price.doubleValue,
            quantity: parseInt(v.mapValue.fields.quantity.integerValue, 10),
            imageUrl: v.mapValue.fields.imageUrl?.stringValue || ""
          })) || [],
          total: doc.fields.total?.doubleValue || 0,
          customerName: doc.fields.customerName?.stringValue || "",
          mobile: doc.fields.mobile?.stringValue || "",
          address: doc.fields.address?.stringValue || "",
          paymentMethod: doc.fields.paymentMethod?.stringValue || "",
          status: doc.fields.status?.stringValue || "pending",
          orderDate: doc.fields.orderDate?.stringValue || ""
        }));
      
      return orders;
    }

    function getStarRating(rating) {
      return '★';
    }

    function parseFeatures(description) {
      if (!description) return [];
      const lines = description.split('\n').filter(line => line.trim());
      return lines.slice(0, 6);
    }

    // Image preview
    document.getElementById("p-image").addEventListener("change", (e) => {
      const file = e.target.files[0];
      if (file) {
        const reader = new FileReader();
        reader.onload = (event) => {
          productImageBase64 = event.target.result;
          const preview = document.getElementById("image-preview");
          preview.src = productImageBase64;
          preview.classList.add("visible");
        };
        reader.readAsDataURL(file);
      }
    });

    // Search functionality
    document.getElementById("search-input").addEventListener("input", (e) => {
      const searchTerm = e.target.value.toLowerCase().trim();
      currentPage = 1;
      filterAndDisplayProducts(searchTerm, selectedCategory);
    });

    // Modal Controls
    document.getElementById("cart-icon").addEventListener("click", () => {
      document.getElementById("cart-modal").classList.add("active");
      renderCartModal();
    });

    document.getElementById("close-cart").addEventListener("click", () => {
      document.getElementById("cart-modal").classList.remove("active");
    });

    document.getElementById("close-checkout").addEventListener("click", () => {
      document.getElementById("checkout-modal").classList.remove("active");
    });

    document.getElementById("close-payment").addEventListener("click", () => {
      document.getElementById("payment-modal").classList.remove("active");
    });

    // Payment option selection
    document.querySelectorAll('.payment-option').forEach(option => {
      option.addEventListener('click', function() {
        document.querySelectorAll('.payment-option').forEach(opt => opt.classList.remove('selected'));
        this.classList.add('selected');
        this.querySelector('input[type="radio"]').checked = true;
      });
    });

    // Category selection
    document.querySelectorAll('.category-card').forEach(card => {
      card.addEventListener('click', function() {
        const category = this.getAttribute('data-category');
        
        document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));
        this.classList.add('active');
        
        selectedCategory = category;
        currentPage = 1;
        
        const categoryNames = {
          'smartphones': '📱 Smartphones',
          'laptops': '💻 Laptops',
          'audio': '🎧 Audio',
          'wearables': '⌚ Wearables',
          'cameras': '📷 Cameras'
        };
        
        document.getElementById('products-title').textContent = categoryNames[category];
        
        const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
        filterAndDisplayProducts(searchTerm, category);
      });
    });

    // Navigation
    document.getElementById("btn-orders").addEventListener("click", () => {
      document.getElementById("products-page").classList.add("hidden");
      document.getElementById("orders-page").classList.remove("hidden");
      loadOrders();
    });

    document.querySelector(".logo").addEventListener("click", () => {
      document.getElementById("orders-page").classList.add("hidden");
      document.getElementById("products-page").classList.remove("hidden");
      
      document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));
      selectedCategory = null;
      currentPage = 1;
      document.getElementById('products-title').textContent = '🔥 Featured Products';
      document.getElementById("search-input").value = '';
      
      filterAndDisplayProducts('', null);
    });

    function filterAndDisplayProducts(searchTerm, category) {
      let filteredProducts = allProducts;
      
      if (category) {
        filteredProducts = filteredProducts.filter(p => p.category === category);
      }
      
      if (searchTerm) {
        filteredProducts = filteredProducts.filter(p => 
          p.title.toLowerCase().includes(searchTerm) || 
          p.desc.toLowerCase().includes(searchTerm)
        );
      }
      
      displayProducts(filteredProducts);
    }

    function displayProducts(products) {
      const container = document.getElementById("product-list");
      container.innerHTML = "";

    //   const hero = document.getElementById("hero-section");
    //   if (hero) {
    //     hero.style.display = "none";
    //   }

      if (products.length === 0) {
        container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📦</div><p>No products found</p></div>';
        document.getElementById("pagination-container").innerHTML = "";
        return;
      }

      const startIndex = (currentPage - 1) * productsPerPage;
      const endIndex = startIndex + productsPerPage;
      const paginatedProducts = products.slice(startIndex, endIndex);

      paginatedProducts.forEach(product => {
        const card = document.createElement("div");
        card.className = "product-card-horizontal";
        
        let imageHTML = product.imageUrl ? 
          `<img src="${product.imageUrl}" alt="${product.title}" class="product-image-horizontal" />` : 
          `<div class="product-image-placeholder">📱</div>`;
        
        const inventoryClass = product.inventory < 5 ? 'low' : '';
        const inventoryText = product.inventory < 5 ? `Only ${product.inventory} left!` : `In Stock: ${product.inventory}`;
        
        const features = parseFeatures(product.desc);
        let featuresHTML = '';
        if (features.length > 0) {
          featuresHTML = '<ul class="product-features">';
          features.forEach(feature => {
            featuresHTML += `<li>${feature}</li>`;
          });
          featuresHTML += '</ul>';
        }
        
        card.innerHTML = `
          <div class="product-image-container">
            ${imageHTML}
          </div>
          <div class="product-details-container">
            <h3 class="product-title-horizontal">${product.title}</h3>
            <div class="product-rating-horizontal">
              <span class="star-icon">${getStarRating(product.rating)}</span>
              <span>${product.rating.toFixed(1)}</span>
            </div>
            ${featuresHTML}
            <div class="product-bottom-section">
              <div class="product-price-section">
                <div class="product-price-horizontal">₹${product.price.toFixed(2)}</div>
                <div class="product-inventory-horizontal ${inventoryClass}">${inventoryText}</div>
              </div>
              <div class="product-actions-horizontal" id="actions-${product.docName}"></div>
            </div>
          </div>
        `;

        const actionsContainer = card.querySelector(`#actions-${product.docName}`);

        if (isAdmin) {
          const btnUpdate = document.createElement("button");
          btnUpdate.className = "btn-update";
          btnUpdate.textContent = "Update";
          btnUpdate.addEventListener("click", async () => {
            const newTitle = prompt("New title:", product.title) || product.title;
            const newDesc = prompt("New description:", product.desc) || product.desc;
            const newPrice = parseFloat(prompt("New price:", product.price)) || product.price;
            const newInventory = parseInt(prompt("New inventory:", product.inventory), 10) || product.inventory;
            const newRating = parseFloat(prompt("New rating (1-5):", product.rating)) || product.rating;
            try {
              await updateProduct(firebaseIdToken, product.docName, { 
                title: newTitle, 
                description: newDesc, 
                price: newPrice, 
                inventory: newInventory,
                category: product.category,
                rating: newRating
              });
              await loadProducts();
            } catch (err) { alert("Update failed: "+err.message); }
          });

          const btnDelete = document.createElement("button");
          btnDelete.className = "btn-delete";
          btnDelete.textContent = "Delete";
          btnDelete.addEventListener("click", async () => {
            if(confirm("Delete this product?")) {
              try {
                await deleteProduct(firebaseIdToken, product.docName);
                await loadProducts();
              } catch(err){ alert("Delete failed: "+err.message); }
            }
          });

          actionsContainer.appendChild(btnUpdate);
          actionsContainer.appendChild(btnDelete);
        } else {
          const btnCart = document.createElement("button");
          btnCart.className = "btn-cart";
          btnCart.textContent = "Add to Cart";
          btnCart.addEventListener("click", async () => {
            await addToCart(product);
          });
          actionsContainer.appendChild(btnCart);
        }

        container.appendChild(card);
      });

      renderPagination(products.length);
    }

    function renderPagination(totalProducts) {
      const paginationContainer = document.getElementById("pagination-container");
      paginationContainer.innerHTML = "";

      const totalPages = Math.ceil(totalProducts / productsPerPage);

      if (totalPages <= 1) return;

      const prevBtn = document.createElement("button");
      prevBtn.className = "pagination-btn";
      prevBtn.textContent = "Previous";
      prevBtn.disabled = currentPage === 1;
      prevBtn.addEventListener("click", () => {
        if (currentPage > 1) {
          currentPage--;
          const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
          filterAndDisplayProducts(searchTerm, selectedCategory);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      paginationContainer.appendChild(prevBtn);

      for (let i = 1; i <= totalPages; i++) {
        const pageBtn = document.createElement("button");
        pageBtn.className = "pagination-btn";
        if (i === currentPage) {
          pageBtn.classList.add("active");
        }
        pageBtn.textContent = i;
        pageBtn.addEventListener("click", () => {
          currentPage = i;
          const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
          filterAndDisplayProducts(searchTerm, selectedCategory);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        });
        paginationContainer.appendChild(pageBtn);
      }

      const nextBtn = document.createElement("button");
      nextBtn.className = "pagination-btn";
      nextBtn.textContent = "Next";
      nextBtn.disabled = currentPage === totalPages;
      nextBtn.addEventListener("click", () => {
        if (currentPage < totalPages) {
          currentPage++;
          const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
          filterAndDisplayProducts(searchTerm, selectedCategory);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }
      });
      paginationContainer.appendChild(nextBtn);

      const info = document.createElement("div");
      info.className = "pagination-info";
      info.textContent = `Page ${currentPage} of ${totalPages}`;
      paginationContainer.appendChild(info);
    }

    async function handleCredentialResponse(response) {
      const id_token = response.credential;
      try {
        const userData = await googleSignIn(id_token);
        firebaseUser = userData;
        firebaseIdToken = userData.idToken;

        document.getElementById("login-screen").style.display = "none";
        document.getElementById("app-screen").classList.add("active");
        document.getElementById("user-email").textContent = userData.email.split('@')[0];
        document.getElementById("btn-signout").classList.remove("hidden");

        const adminSection = document.getElementById("admin-section");
        const adminEmails = ["kavinwork94@gmail.com"];
        isAdmin = adminEmails.includes(userData.email);
        
        if (isAdmin) {
          adminSection.classList.remove("hidden");
          document.getElementById("cart-icon").classList.add("hidden");
        } else {
          document.getElementById("cart-icon").classList.remove("hidden");
          const userId = firebaseUser.localId || firebaseUser.email.replace(/[@.]/g,'_');
          const savedCart = await getCart(userId);
          cart = savedCart.items || [];
          updateCartBadge();
        }

        await loadProducts();
      } catch (err) {
        console.error("Login / initialization error:", err);
        alert("Login failed: " + err.message);
      }
    }

    function updateCartBadge() {
      const badge = document.getElementById("cart-badge");
      const totalItems = cart.reduce((sum, item) => sum + item.quantity, 0);
      badge.textContent = totalItems;
      if (totalItems === 0) {
        badge.style.display = "none";
      } else {
        badge.style.display = "flex";
      }
    }

    async function loadProducts() {
      try {
        const data = await getProducts();
        allProducts = [];

        if (data.documents && Array.isArray(data.documents)) {
          data.documents.forEach(doc => {
            const f = doc.fields;
            const title = f.title?.stringValue || "";
            const desc = f.description?.stringValue || "";
            const price = f.price?.doubleValue || 0;
            const inventory = f.inventory?.doubleValue || 0;
            const imageUrl = f.image?.stringValue || "";
            const category = f.category?.stringValue || "smartphones";
            const rating = f.rating?.doubleValue || 4.5;
            const docName = doc.name.split("/").pop();

            allProducts.push({
              docName,
              title,
              desc,
              price,
              inventory,
              imageUrl,
              category,
              rating
            });
          });
        }

        const searchTerm = document.getElementById("search-input").value.toLowerCase().trim();
        filterAndDisplayProducts(searchTerm, selectedCategory);
      } catch (err) {
        console.error("loadProducts error:", err);
      }
    }

    async function addToCart(product) {
      const existing = cart.find(p => p.docName===product.docName);
      if(existing) existing.quantity = (existing.quantity||1)+1;
      else cart.push({...product, quantity:1});
      updateCartBadge();
      const userId = firebaseUser.localId || firebaseUser.email.replace(/[@.]/g,'_');
      await saveCart(firebaseIdToken, userId, cart);
    }

    async function removeFromCart(docName) {
      cart = cart.filter(item => item.docName!==docName);
      updateCartBadge();
      renderCartModal();
      const userId = firebaseUser.localId || firebaseUser.email.replace(/[@.]/g,'_');
      await saveCart(firebaseIdToken, userId, cart);
    }

    function renderCartModal() {
      const container = document.getElementById("cart-items-container");
      container.innerHTML = "";
      
      if (cart.length === 0) {
        container.innerHTML = '<div class="empty-cart"><div class="empty-cart-icon">🛍️</div><p>Your cart is empty</p></div>';
        return;
      }

      let total = 0;
      cart.forEach(item => {
        const cartItem = document.createElement("div");
        cartItem.className = "cart-item";
        
        let imageHTML = item.imageUrl ? 
          `<img src="${item.imageUrl}" alt="${item.title}" class="cart-item-image" />` : 
          `<div class="cart-item-image">📱</div>`;
        
        cartItem.innerHTML = `
          ${imageHTML}
          <div class="cart-item-details">
            <h4>${item.title}</h4>
            <p>${item.desc}</p>
            <div class="cart-item-price">₹${item.price.toFixed(2)} × ${item.quantity} = ₹${(item.price * item.quantity).toFixed(2)}</div>
          </div>
        `;

        const btnRemove = document.createElement("button");
        btnRemove.className = "cart-item-remove";
        btnRemove.textContent = "Remove";
        btnRemove.addEventListener("click", () => removeFromCart(item.docName));
        cartItem.appendChild(btnRemove);

        container.appendChild(cartItem);
        total += item.price * item.quantity;
      });

      const totalSection = document.createElement("div");
      totalSection.className = "cart-total-section";
      totalSection.innerHTML = `
        <div class="cart-total-amount">Total: ₹${total.toFixed(2)}</div>
        <button class="btn-checkout" id="btn-checkout-now">Order Now</button>
      `;
      container.appendChild(totalSection);

      document.getElementById("btn-checkout-now").addEventListener("click", () => {
        document.getElementById("cart-modal").classList.remove("active");
        document.getElementById("checkout-modal").classList.add("active");
      });
    }

    document.getElementById("btn-proceed-payment").addEventListener("click", () => {
      const name = document.getElementById("checkout-name").value.trim();
      const mobile = document.getElementById("checkout-mobile").value.trim();
      const address = document.getElementById("checkout-address").value.trim();

      if (!name || !mobile || !address) {
        alert("Please fill all delivery details");
        return;
      }

      currentOrderDetails = { name, mobile, address };
      document.getElementById("checkout-modal").classList.remove("active");
      document.getElementById("payment-modal").classList.add("active");
    });

    document.getElementById("btn-place-order").addEventListener("click", async () => {
      const paymentMethod = document.querySelector('input[name="payment"]:checked').value;
      const paymentNames = {
        'cod': 'Cash on Delivery',
        'gpay': 'Google Pay',
        'phonepe': 'PhonePe',
        'card': 'Credit/Debit Card'
      };

      const total = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
      
      const orderData = {
        items: cart,
        total: total,
        customerName: currentOrderDetails.name,
        mobile: currentOrderDetails.mobile,
        address: currentOrderDetails.address,
        paymentMethod: paymentNames[paymentMethod]
      };

      try {
        const userId = firebaseUser.localId || firebaseUser.email.replace(/[@.]/g,'_');
        await saveOrder(firebaseIdToken, userId, orderData);
        
        cart = [];
        await saveCart(firebaseIdToken, userId, cart);
        updateCartBadge();
        
        document.getElementById("payment-modal").classList.remove("active");
        
        const successPopup = document.getElementById("success-popup");
        successPopup.classList.add("active");
        
        setTimeout(() => {
          successPopup.classList.remove("active");
          document.getElementById("checkout-name").value = "";
          document.getElementById("checkout-mobile").value = "";
          document.getElementById("checkout-address").value = "";
        }, 3000);
        
      } catch (err) {
        alert("Order failed: " + err.message);
      }
    });

    async function loadOrders() {
      const container = document.getElementById("orders-list");
      container.innerHTML = "";
      
      try {
        const userId = firebaseUser.localId || firebaseUser.email.replace(/[@.]/g,'_');
        const orders = await getOrders(userId);
        
        if (orders.length === 0) {
          container.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📦</div><p>No orders yet</p></div>';
          return;
        }

        orders.forEach(order => {
          const orderCard = document.createElement("div");
          orderCard.className = "order-card";
          
          const orderDate = new Date(order.orderDate).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'short',
            year: 'numeric'
          });
          
          const statusClass = order.status === 'completed' ? 'completed' : 'pending';
          
          let itemsHTML = '';
          order.items.forEach(item => {
            itemsHTML += `
              <div class="order-item">
                <span>${item.title} × ${item.quantity}</span>
                <span>₹${(item.price * item.quantity).toFixed(2)}</span>
              </div>
            `;
          });
          
          orderCard.innerHTML = `
            <div class="order-header">
              <div>
                <div class="order-id">Order #${order.id.substring(0, 8)}</div>
                <div style="font-size:0.85rem;color:#666;margin-top:5px;">${orderDate}</div>
              </div>
              <div class="order-status ${statusClass}">${order.status}</div>
            </div>
            <div class="order-items">${itemsHTML}</div>
            <div style="font-size:0.9rem;color:#666;margin-bottom:5px;">
              <strong>Delivery:</strong> ${order.customerName}, ${order.mobile}
            </div>
            <div style="font-size:0.9rem;color:#666;margin-bottom:10px;">
              <strong>Payment:</strong> ${order.paymentMethod}
            </div>
            <div class="order-total">Total: ₹${order.total.toFixed(2)}</div>
          `;
          
          container.appendChild(orderCard);
        });
      } catch (err) {
        console.error("Load orders error:", err);
      }
    }

    document.getElementById("btn-add").addEventListener("click", async ()=>{
      if(!firebaseIdToken){ alert("Login as admin"); return; }
      const title=document.getElementById("p-title").value.trim();
      const desc=document.getElementById("p-desc").value.trim();
      const price=parseFloat(document.getElementById("p-price").value);
      const inventory=parseInt(document.getElementById("p-inventory").value,10);
      const category=document.getElementById("p-category").value;
      const rating=parseFloat(document.getElementById("p-rating").value);
      
      if(!title||isNaN(price)){ 
        const msg = document.getElementById("admin-msg");
        msg.textContent="Title & Price are required";
        msg.className = "admin-msg error";
        return; 
      }
      
      try{
        const productData = {
          title, 
          description:desc, 
          price, 
          inventory,
          category,
          rating
        };
        if (productImageBase64) {
          productData.image = productImageBase64;
        }
        
        await addProduct(firebaseIdToken, productData);
        
        const msg = document.getElementById("admin-msg");
        msg.textContent="Product added successfully!";
        msg.className = "admin-msg success";
        
        document.getElementById("p-title").value="";
        document.getElementById("p-desc").value="";
        document.getElementById("p-price").value="";
        document.getElementById("p-inventory").value="1";
        document.getElementById("p-category").value="smartphones";
        document.getElementById("p-rating").value="4.5";
        document.getElementById("p-image").value="";
        document.getElementById("image-preview").classList.remove("visible");
        productImageBase64 = null;
        
        await loadProducts();
        setTimeout(() => { msg.textContent = ""; }, 3000);
      }catch(err){ 
        const msg = document.getElementById("admin-msg");
        msg.textContent="Error: "+err.message;
        msg.className = "admin-msg error";
      }
    });

    document.getElementById("btn-signout").addEventListener("click", ()=>{
      firebaseUser=null;
      firebaseIdToken=null;
      cart=[];
      productImageBase64=null;
      selectedCategory=null;
      allProducts=[];
      isAdmin=false;
      currentPage=1;
      
      document.getElementById("login-screen").style.display = "flex";
      document.getElementById("app-screen").classList.remove("active");
      document.getElementById("admin-section").classList.add("hidden");
      document.getElementById("product-list").innerHTML = "";
      document.getElementById("hero-section").style.display = "block";
      document.getElementById("orders-page").classList.add("hidden");
      document.getElementById("products-page").classList.remove("hidden");
      document.getElementById("cart-icon").classList.add("hidden");
      document.getElementById("search-input").value = "";
      document.getElementById("pagination-container").innerHTML = "";
      document.querySelectorAll('.category-card').forEach(c => c.classList.remove('active'));
      updateCartBadge();
    });

    window.handleCredentialResponse = handleCredentialResponse;

    window.onload=()=>{
      google.accounts.id.initialize({
        client_id:"13517681697-cldn96hgnjh247b8mvpjd3kv610qr5uc.apps.googleusercontent.com",
        callback:handleCredentialResponse
      });
      google.accounts.id.renderButton(document.getElementById("g_id_signin"),{theme:"outline",size:"large"});
    };