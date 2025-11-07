const axios = require('axios');
const FormData = require('form-data');
const logger = require('../utils/logger');
const databaseService = require('./databaseService');

class WordPressService {
  constructor() {
    this.cache = new Map();
  }

  async initialize() {
    logger.info('تم تهيئة خدمة WordPress');
    return true;
  }

  async testConnection(account) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/users/me');
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        user: response.data,
        message: 'تم الاتصال بنجاح'
      };
    } catch (error) {
      logger.error(`خطأ في اختبار الاتصال مع WordPress ${account.name}:`, error);
      return {
        success: false,
        error: error.message,
        message: 'فشل في الاتصال'
      };
    }
  }

  buildApiUrl(baseUrl, endpoint) {
    const base = baseUrl.replace(/\/$/, '');
    const ep = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    return `${base}${ep}`;
  }

  async createPost(account, postData, category) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/posts');
      
      const wpPostData = {
        title: postData.title,
        content: postData.content,
        status: postData.status || 'publish',
        excerpt: postData.excerpt || '',
        categories: await this.getCategoryId(account, category),
        featured_media: null,
        author: await this.getAuthorId(account),
        date: new Date().toISOString(),
        format: 'standard',
        meta: {
          source: 'automation',
          imported_at: new Date().toISOString()
        }
      };

      const response = await axios.post(url, wpPostData, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const post = response.data;
      
      await databaseService.query(
        'UPDATE wordpress_accounts SET last_used_at = CURRENT_TIMESTAMP WHERE id = $1',
        [account.id]
      );

      logger.info(`تم إنشاء مقال جديد في WordPress: ${post.id}`);
      
      return {
        success: true,
        postId: post.id,
        url: post.link,
        status: 'published',
        data: post
      };
    } catch (error) {
      logger.error(`خطأ في إنشاء مقال WordPress:`, error);
      
      if (error.response) {
        logger.error('استجابة الخطأ:', error.response.data);
      }
      
      return {
        success: false,
        error: error.message,
        status: 'failed'
      };
    }
  }

  async updatePost(account, postId, updateData) {
    try {
      const url = this.buildApiUrl(account.url, `/wp-json/wp/v2/posts/${postId}`);
      
      const response = await axios.post(url, updateData, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 30000
      });

      const post = response.data;
      logger.info(`تم تحديث المقال في WordPress: ${postId}`);
      
      return {
        success: true,
        postId: post.id,
        url: post.link,
        status: 'updated',
        data: post
      };
    } catch (error) {
      logger.error(`خطأ في تحديث مقال WordPress:`, error);
      return {
        success: false,
        error: error.message,
        status: 'failed'
      };
    }
  }

  async deletePost(account, postId) {
    try {
      const url = this.buildApiUrl(account.url, `/wp-json/wp/v2/posts/${postId}`);
      
      const response = await axios.delete(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 15000
      });

      logger.info(`تم حذف المقال من WordPress: ${postId}`);
      
      return {
        success: true,
        postId: postId,
        status: 'deleted',
        data: response.data
      };
    } catch (error) {
      logger.error(`خطأ في حذف مقال WordPress:`, error);
      return {
        success: false,
        error: error.message,
        status: 'failed'
      };
    }
  }

  async getPosts(account, options = {}) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/posts');
      const params = new URLSearchParams({
        per_page: options.per_page || 10,
        page: options.page || 1,
        status: options.status || 'publish',
        search: options.search || '',
        categories: options.categories || '',
        orderby: options.orderby || 'date',
        order: options.order || 'desc'
      });

      const response = await axios.get(`${url}?${params}`, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 20000
      });

      return {
        success: true,
        posts: response.data,
        total: parseInt(response.headers['x-wp-total'] || '0'),
        totalPages: parseInt(response.headers['x-wp-totalpages'] || '0'),
        currentPage: options.page || 1
      };
    } catch (error) {
      logger.error(`خطأ في جلب المقالات من WordPress:`, error);
      return {
        success: false,
        error: error.message,
        posts: [],
        total: 0,
        totalPages: 0
      };
    }
  }

  async getPost(account, postId) {
    try {
      const url = this.buildApiUrl(account.url, `/wp-json/wp/v2/posts/${postId}`);
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        post: response.data
      };
    } catch (error) {
      logger.error(`خطأ في جلب المقال من WordPress:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async uploadMedia(account, mediaData) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/media');
      
      const formData = new FormData();
      formData.append('file', mediaData.buffer, {
        filename: mediaData.filename,
        contentType: mediaData.mimetype
      });
      
      if (mediaData.title) {
        formData.append('title', mediaData.title);
      }
      
      if (mediaData.alt_text) {
        formData.append('alt_text', mediaData.alt_text);
      }

      const response = await axios.post(url, formData, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: formData.getHeaders(),
        timeout: 60000
      });

      const media = response.data;
      logger.info(`تم رفع ملف جديد إلى WordPress: ${media.id}`);
      
      return {
        success: true,
        mediaId: media.id,
        url: media.source_url,
        data: media
      };
    } catch (error) {
      logger.error(`خطأ في رفع ملف إلى WordPress:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getCategories(account) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/categories');
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        categories: response.data
      };
    } catch (error) {
      logger.error(`خطأ في جلب التصنيفات من WordPress:`, error);
      return {
        success: false,
        error: error.message,
        categories: []
      };
    }
  }

  async createCategory(account, categoryData) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/categories');
      
      const response = await axios.post(url, {
        name: categoryData.name,
        slug: categoryData.slug || categoryData.name.toLowerCase().replace(/\s+/g, '-'),
        description: categoryData.description || '',
        parent: categoryData.parent || 0
      }, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 15000
      });

      const category = response.data;
      logger.info(`تم إنشاء تصنيف جديد في WordPress: ${category.id}`);
      
      return {
        success: true,
        categoryId: category.id,
        data: category
      };
    } catch (error) {
      logger.error(`خطأ في إنشاء تصنيف WordPress:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getCategoryId(account, categoryName) {
    try {
      const cacheKey = `${account.id}_${categoryName}`;
      
      if (this.cache.has(cacheKey)) {
        return this.cache.get(cacheKey);
      }

      const categoriesResult = await this.getCategories(account);
      
      if (!categoriesResult.success) {
        return 1;
      }

      let categoryId = 1;
      const categories = categoriesResult.categories;
      
      const existingCategory = categories.find(cat => 
        cat.name.toLowerCase() === categoryName.toLowerCase() ||
        cat.slug === categoryName.toLowerCase().replace(/\s+/g, '-')
      );

      if (existingCategory) {
        categoryId = existingCategory.id;
      } else {
        const createResult = await this.createCategory(account, {
          name: categoryName,
          description: `تصنيف تم إنشاؤه تلقائياً للإعلانات العقارية`
        });
        
        if (createResult.success) {
          categoryId = createResult.categoryId;
        }
      }

      this.cache.set(cacheKey, categoryId);
      return categoryId;
    } catch (error) {
      logger.error(`خطأ في الحصول على معرف التصنيف:`, error);
      return 1;
    }
  }

  async getAuthorId(account) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/users/me');
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return response.data.id;
    } catch (error) {
      logger.error('خطأ في الحصول على معرف الكاتب:', error);
      return 1;
    }
  }

  async getUsers(account) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/users');
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        users: response.data
      };
    } catch (error) {
      logger.error(`خطأ في جلب المستخدمين من WordPress:`, error);
      return {
        success: false,
        error: error.message,
        users: []
      };
    }
  }

  async createUser(account, userData) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/users');
      
      const wpUserData = {
        username: userData.username,
        name: userData.name || userData.username,
        email: userData.email,
        password: userData.password,
        roles: userData.roles || ['subscriber'],
        meta: {
          phone: userData.phone || '',
          address: userData.address || ''
        }
      };

      const response = await axios.post(url, wpUserData, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 15000
      });

      const user = response.data;
      logger.info(`تم إنشاء مستخدم جديد في WordPress: ${user.id}`);
      
      return {
        success: true,
        userId: user.id,
        data: user
      };
    } catch (error) {
      logger.error(`خطأ في إنشاء مستخدم WordPress:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getComments(account, postId = null) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/comments');
      const params = new URLSearchParams();
      
      if (postId) {
        params.append('post', postId);
      }
      
      const response = await axios.get(`${url}?${params}`, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        comments: response.data
      };
    } catch (error) {
      logger.error(`خطأ في جلب التعليقات من WordPress:`, error);
      return {
        success: false,
        error: error.message,
        comments: []
      };
    }
  }

  async createComment(account, commentData) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2/comments');
      
      const response = await axios.post(url, {
        post: commentData.post_id,
        content: commentData.content,
        author_name: commentData.author_name,
        author_email: commentData.author_email,
        author_url: commentData.author_url || '',
        status: commentData.status || 'approved'
      }, {
        auth: {
          username: account.username,
          password: account.password
        },
        headers: {
          'Content-Type': 'application/json'
        },
        timeout: 15000
      });

      const comment = response.data;
      logger.info(`تم إنشاء تعليق جديد في WordPress: ${comment.id}`);
      
      return {
        success: true,
        commentId: comment.id,
        data: comment
      };
    } catch (error) {
      logger.error(`خطأ في إنشاء تعليق WordPress:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getSiteInfo(account) {
    try {
      const url = this.buildApiUrl(account.url, '/wp-json/wp/v2');
      
      const response = await axios.get(url, {
        auth: {
          username: account.username,
          password: account.password
        },
        timeout: 10000
      });

      return {
        success: true,
        info: response.data,
        siteName: response.data.name,
        siteDescription: response.data.description,
        siteUrl: response.data.url,
        currentUser: response.data.current_user
      };
    } catch (error) {
      logger.error(`خطأ في جلب معلومات الموقع:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async searchPosts(account, searchTerm, options = {}) {
    try {
      const searchOptions = {
        ...options,
        search: searchTerm
      };
      
      return await this.getPosts(account, searchOptions);
    } catch (error) {
      logger.error(`خطأ في البحث عن المقالات:`, error);
      return {
        success: false,
        error: error.message,
        posts: []
      };
    }
  }

  async getPostsByCategory(account, categoryId, options = {}) {
    try {
      const categoryOptions = {
        ...options,
        categories: categoryId
      };
      
      return await this.getPosts(account, categoryOptions);
    } catch (error) {
      logger.error(`خطأ في جلب المقالات حسب التصنيف:`, error);
      return {
        success: false,
        error: error.message,
        posts: []
      };
    }
  }

  async duplicatePost(account, postId, newTitle) {
    try {
      const originalPost = await this.getPost(account, postId);
      
      if (!originalPost.success) {
        throw new Error('لم يتم العثور على المقال الأصلي');
      }

      const post = originalPost.post;
      const duplicatedData = {
        title: newTitle || `نسخة من: ${post.title.rendered}`,
        content: post.content.rendered,
        excerpt: post.excerpt.rendered,
        status: 'draft',
        categories: post.categories,
        featured_media: post.featured_media,
        meta: {
          ...post.meta,
          duplicated_from: post.id,
          duplicated_at: new Date().toISOString()
        }
      };

      return await this.createPost(account, duplicatedData, '');
    } catch (error) {
      logger.error(`خطأ في نسخ المقال:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  async getPostStats(account, postId) {
    try {
      const postResult = await this.getPost(account, postId);
      
      if (!postResult.success) {
        throw new Error('لم يتم العثور على المقال');
      }

      const post = postResult.post;
      const stats = {
        postId: post.id,
        title: post.title.rendered,
        status: post.status,
        publishedAt: post.date,
        modifiedAt: post.modified,
        author: post._embedded?.author?.[0]?.name || 'غير معروف',
        categories: post._embedded?.['wp:term']?.[0]?.map(cat => cat.name) || [],
        tags: post._embedded?.['wp:term']?.[1]?.map(tag => tag.name) || [],
        featuredImage: post._embedded?.['wp:featuredmedia']?.[0]?.source_url || null,
        commentCount: post.comment_status === 'open' ? 
          (await this.getComments(account, postId)).comments.length : 0,
        wordCount: this.countWords(post.content.rendered),
        readingTime: Math.ceil(this.countWords(post.content.rendered) / 200)
      };

      return {
        success: true,
        stats: stats
      };
    } catch (error) {
      logger.error(`خطأ في جلب إحصائيات المقال:`, error);
      return {
        success: false,
        error: error.message
      };
    }
  }

  countWords(htmlContent) {
    const textContent = htmlContent.replace(/<[^>]*>/g, '');
    return textContent.trim().split(/\s+/).length;
  }

  async bulkOperation(account, operation, postIds, options = {}) {
    const results = {
      success: [],
      failed: [],
      total: postIds.length
    };

    for (const postId of postIds) {
      try {
        let result;
        
        switch (operation) {
          case 'delete':
            result = await this.deletePost(account, postId);
            break;
          case 'publish':
            result = await this.updatePost(account, postId, { status: 'publish' });
            break;
          case 'draft':
            result = await this.updatePost(account, postId, { status: 'draft' });
            break;
          default:
            throw new Error(`عملية غير مدعومة: ${operation}`);
        }

        if (result.success) {
          results.success.push({ postId, operation });
        } else {
          results.failed.push({ postId, operation, error: result.error });
        }

        if (options.delay) {
          await new Promise(resolve => setTimeout(resolve, options.delay));
        }
      } catch (error) {
        results.failed.push({ postId, operation, error: error.message });
      }
    }

    logger.info(`تمت العملية المجمعة ${operation} على ${results.total} مقال. نجح: ${results.success.length}, فشل: ${results.failed.length}`);
    
    return results;
  }

  clearCache() {
    this.cache.clear();
    logger.info('تم مسح ذاكرة التخزين المؤقت لـ WordPress');
  }
}

module.exports = new WordPressService();